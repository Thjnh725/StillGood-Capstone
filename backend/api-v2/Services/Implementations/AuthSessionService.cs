using System.Data;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace StillGood.Api.V2.Services.Implementations;

public sealed class AuthSessionService(V2DbContext db, IOptions<JwtOptions> options,
    IHttpContextAccessor accessor, IAccountService accounts, IWebHostEnvironment environment) : IAuthSessionService
{
    public const string CookieName = "stillgood_dotnet_refresh";
    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    private byte[] EncryptionKey => HMACSHA256.HashData(Encoding.UTF8.GetBytes(options.Value.SecretKey), Encoding.UTF8.GetBytes("StillGood.RefreshToken.Encryption.v1"));
    private string Protect(string token)
    {
        var plain = Encoding.UTF8.GetBytes(token);
        var nonce = RandomNumberGenerator.GetBytes(12);
        var tag = new byte[16];
        var cipher = new byte[plain.Length];
        using var aes = new AesGcm(EncryptionKey, 16);
        aes.Encrypt(nonce, plain, cipher, tag);
        return Convert.ToBase64String(nonce.Concat(tag).Concat(cipher).ToArray());
    }
    private string Unprotect(string envelope)
    {
        var data = Convert.FromBase64String(envelope);
        var plain = new byte[data.Length - 28];
        using var aes = new AesGcm(EncryptionKey, 16);
        aes.Decrypt(data.AsSpan(0, 12), data.AsSpan(28), data.AsSpan(12, 16), plain);
        return Encoding.UTF8.GetString(plain);
    }
    public static bool IsValid(AuthSession session, DateTime now) => !session.Revoked && session.ExpiresAt > now &&
        (session.RememberMe || session.LastUsedAt.AddHours(24) > now);

    public async Task<object> Create(int id, string username, string name, string? email, string role,
        string? approval, string? rejection)
    {
        var context = accessor.HttpContext!;
        var remember = context.Items["auth:remember"] is true;
        // Role switching preserves the original password authentication time and remember preference.
        var authenticatedAt = DateTime.UtcNow;
        var sid = context.User.FindFirst("sid")?.Value;
        if (!context.Request.Path.Equals("/api/auth/login") && Guid.TryParse(sid, out var previousId))
        {
            var previous = await db.Set<AuthSession>().FindAsync(previousId);
            if (previous != null && IsValid(previous, authenticatedAt))
            {
                remember = previous.RememberMe;
                authenticatedAt = previous.AuthenticatedAt;
            }
        }
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(48));
        var session = new AuthSession { Id = Guid.NewGuid(), UserId = id, Role = role, Username = username,
            FullName = name, Email = email, TokenHash = Hash(token), TokenEnvelope = Protect(token), RememberMe = remember,
            AuthenticatedAt = authenticatedAt, LastUsedAt = DateTime.UtcNow, ExpiresAt = DateTime.UtcNow.AddDays(30) };
        db.Add(session);
        await db.SaveChangesAsync(context.RequestAborted);
        WriteCookie(token, session);
        return Issue(session, approval, rejection);
    }

    public async Task<object> Refresh(CancellationToken ct)
    {
        var context = accessor.HttpContext!;
        // A custom header requires a CORS preflight, preventing cross-site form refresh/logout.
        Require(context.Request.Headers["X-StillGood-Client"] == "web", "Invalid refresh request.", 403);
        var token = context.Request.Cookies[CookieName];
        Require(!string.IsNullOrEmpty(token) && token.Length <= 256, "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
        var hash = Hash(token!);
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        // UPDLOCK serializes concurrent rotations across tabs and API instances.
        var session = await db.Set<AuthSession>().FromSqlInterpolated($"SELECT * FROM dbo.AuthSession WITH (UPDLOCK) WHERE TokenHash={hash} OR PreviousHash={hash}").SingleOrDefaultAsync(ct);
        var now = DateTime.UtcNow;
        Require(session != null && IsValid(session, now), "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
        if (session!.TokenHash != hash && !(session.PreviousUntil > now))
        {
            session.Revoked = true;
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            throw new ApiException(401, "Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.");
        }
        Require(await accounts.IsAccountActive(new RequestActor(session.UserId, session.Role), ct), "Tài khoản không còn hoạt động.", 401);
        var nextToken = session.TokenHash == hash ? Convert.ToHexString(RandomNumberGenerator.GetBytes(48)) : Unprotect(session.TokenEnvelope);
        // Keep the immediately previous generation briefly for parallel browser requests.
        if (session.TokenHash == hash)
        {
            session.PreviousHash = hash;
            session.PreviousUntil = now.AddSeconds(30);
            session.TokenHash = Hash(nextToken);
            session.TokenEnvelope = Protect(nextToken);
        }
        session.LastUsedAt = now;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        WriteCookie(nextToken, session);
        string? approval = null, rejection = null;
        if (session.Role == "Seller")
        {
            var seller = await db.NguoiBan.AsNoTracking().SingleAsync(s => s.MaNguoiBan == session.UserId, ct);
            approval = seller.TrangThaiXetDuyet;
            rejection = seller.LyDoTuChoi;
        }
        return Issue(session, approval, rejection);
    }

    public async Task Logout(CancellationToken ct)
    {
        var context = accessor.HttpContext!;
        Require(context.Request.Headers["X-StillGood-Client"] == "web" || context.User.Identity?.IsAuthenticated == true,
            "Invalid logout request.", 403);
        var token = context.Request.Cookies[CookieName];
        var hash = string.IsNullOrEmpty(token) ? "" : Hash(token);
        var id = Guid.TryParse(context.User.FindFirst("sid")?.Value, out var sid) ? sid : Guid.Empty;
        await db.Set<AuthSession>().Where(s => s.Id == id || s.TokenHash == hash || s.PreviousHash == hash)
            .ExecuteUpdateAsync(update => update.SetProperty(s => s.Revoked, true), ct);
        context.Response.Cookies.Delete(CookieName, CookieOptions());
    }

    public async Task<object> Reauthenticate(string password, CancellationToken ct)
    {
        var user = accessor.HttpContext!.User;
        Require(Guid.TryParse(user.FindFirst("sid")?.Value, out var sid), "Vui lòng đăng nhập lại để xác thực.", 403);
        var session = await db.AuthSessions.SingleAsync(s => s.Id == sid, ct);
        var hash = session.Role switch
        {
            "Seller" => await db.NguoiBan.Where(s => s.MaNguoiBan == session.UserId).Select(s => s.MatKhauHash).SingleAsync(ct),
            "Buyer" => await db.NguoiMua.Where(s => s.MaNguoiMua == session.UserId).Select(s => s.MatKhauHash).SingleAsync(ct),
            _ => ""
        };
        Require(!string.IsNullOrEmpty(hash) && PasswordVerifier.Verify(password, hash), "Mật khẩu xác nhận không chính xác.", 400);
        session.AuthenticatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Issue(session, null, null);
    }

    public async Task RequireRecentAuthentication(CancellationToken ct)
    {
        var user = accessor.HttpContext!.User;
        var sid = Guid.TryParse(user.FindFirst("sid")?.Value, out var value) ? value : Guid.Empty;
        var threshold = DateTime.UtcNow.AddMinutes(-15);
        if (!await db.AuthSessions.AnyAsync(s => s.Id == sid && !s.Revoked && s.AuthenticatedAt > threshold, ct))
            throw new ApiException(403, "Vui lòng xác nhận lại mật khẩu trước khi rút tiền hoặc thay đổi tài khoản nhận tiền.", "REAUTH_REQUIRED");
    }

    private CookieOptions CookieOptions()
    {
        var secure = !environment.IsDevelopment() || accessor.HttpContext!.Request.IsHttps;
        return new() { HttpOnly = true, Secure = secure, SameSite = secure ? SameSiteMode.None : SameSiteMode.Lax,
            Path = "/api/auth", IsEssential = true };
    }

    private void WriteCookie(string token, AuthSession session)
    {
        var cookie = CookieOptions();
        if (session.RememberMe) cookie.Expires = new DateTimeOffset(DateTime.SpecifyKind(session.ExpiresAt, DateTimeKind.Utc));
        accessor.HttpContext!.Response.Cookies.Append(CookieName, token, cookie);
    }

    private object Issue(AuthSession session, string? approval, string? rejection)
    {
        var jwt = options.Value;
        var expires = DateTime.UtcNow.AddMinutes(Math.Clamp(jwt.ExpiresInMinutes, 1, 30));
        var claims = new List<Claim> { new(JwtRegisteredClaimNames.Sub, session.UserId.ToString()),
            new(ClaimTypes.Role, session.Role), new("username", session.Username), new("sid", session.Id.ToString()),
            new("auth_time", new DateTimeOffset(DateTime.SpecifyKind(session.AuthenticatedAt, DateTimeKind.Utc)).ToUnixTimeSeconds().ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()) };
        if (session.Email != null) claims.Add(new(JwtRegisteredClaimNames.Email, session.Email));
        var token = new JwtSecurityToken(jwt.Issuer, jwt.Audience, claims, expires: expires,
            signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SecretKey)), SecurityAlgorithms.HmacSha256));
        return new { accessToken = new JwtSecurityTokenHandler().WriteToken(token), tokenType = "Bearer", expiresAt = expires,
            userId = session.UserId, fullName = session.FullName, email = session.Email, role = session.Role,
            trangThaiXetDuyet = approval, lyDoTuChoi = rejection };
    }
}
