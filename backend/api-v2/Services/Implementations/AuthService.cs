using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class AuthService(V2DbContext db, IOptions<JwtOptions> options, TokenRevocations revoked, AuthSessionService? sessions = null) : IAuthService
{

    private async Task<object> Token(int id, string username, string name, string? email, string role, string? trangThaiXetDuyet = null, string? lyDoTuChoi = null)
    {
        if (sessions != null) return await sessions.Create(id, username, name, email, role, trangThaiXetDuyet, lyDoTuChoi);
        var jwt = options.Value;
        var expires = DateTime.UtcNow.AddMinutes(Math.Clamp(jwt.ExpiresInMinutes, 1, 1440));
        var claims = new List<Claim> { new(JwtRegisteredClaimNames.Sub, id.ToString()), new(ClaimTypes.Role, role), new("username", username), new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()) };
        if (email != null)
            claims.Add(new(JwtRegisteredClaimNames.Email, email));
        var token = new JwtSecurityToken(jwt.Issuer, jwt.Audience, claims, expires: expires,
            signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SecretKey)), SecurityAlgorithms.HmacSha256));
        return new
        {
            accessToken = new JwtSecurityTokenHandler().WriteToken(token),
            tokenType = "Bearer",
            expiresAt = expires,
            userId = id,
            fullName = name,
            email,
            role,
            trangThaiXetDuyet,
            lyDoTuChoi
        };
    }

    public async Task<object> Login(LoginRequest request, string role, CancellationToken ct)
    {
        var username = UsernameRules.Normalize(request.Username);
        switch (role.ToLowerInvariant())
        {
            case "buyer":
                {
                    var u = await db.NguoiMua.SingleOrDefaultAsync(x => x.TaiKhoan == username, ct);
                    Require(u != null && u.TrangThai == "ACTIVE" && PasswordVerifier.Verify(request.Password, u.MatKhauHash), "Tên đăng nhập hoặc mật khẩu không chính xác.", 401);
                    return await Token(u!.MaNguoiMua, u.TaiKhoan, u.HoVaTen, u.Email, "Buyer");
                }
            case "seller":
                {
                    var u = await db.NguoiBan.SingleOrDefaultAsync(x => x.TaiKhoan == username, ct);
                    Require(u != null && u.TrangThaiTaiKhoan == "ACTIVE" && PasswordVerifier.Verify(request.Password, u.MatKhauHash), "Tên đăng nhập hoặc mật khẩu không chính xác.", 401);
                    return await Token(u!.MaNguoiBan, u.TaiKhoan, u.HoVaTen, u.Email, "Seller");
                }
            case "staff":
            case "admin":
                {
                    var u = await db.NhanVien.SingleOrDefaultAsync(x => x.TaiKhoan == username, ct);
                    Require(u != null && u.TrangThai == "ACTIVE" && PasswordVerifier.Verify(request.Password, u.MatKhauHash), "Tên đăng nhập hoặc mật khẩu không chính xác.", 401);
                    var permission = await db.QuyenHeThong.SingleAsync(x => x.MaQuyenHeThong == u!.MaQuyenHeThong, ct);
                    Require(permission.MaQuyen is "ADMIN" or "STAFF", "Invalid role.", 403);
                    return await Token(u!.MaNhanVien, u.TaiKhoan, u.HoVaTen, u.Email, permission.MaQuyen == "ADMIN" ? "Admin" : "Staff");
                }
            case "shipper":
                {
                    var u = await db.NguoiGiaoHang.SingleOrDefaultAsync(x => x.TaiKhoan == username, ct);
                    Require(u != null && u.TrangThaiTaiKhoan == "ACTIVE" && PasswordVerifier.Verify(request.Password, u.MatKhauHash), "Tên đăng nhập hoặc mật khẩu không chính xác.", 401);
                    return await Token(u!.MaShipper, u.TaiKhoan, u.HoTen, "", "Shipper");
                }
            default:
                throw new ApiException(400, "Use buyer, seller, staff, admin or shipper.");
        }
    }

    public async Task<object> RegisterSeller(RequestActor actor, RegisterSellerRequest r, CancellationToken ct)
    {
        var buyer = await db.NguoiMua.SingleAsync(x => x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE", ct);
        var existing = await db.NguoiBan.SingleOrDefaultAsync(x => x.TaiKhoan == buyer.TaiKhoan, ct);
        var resubmitting = existing != null && existing.TrangThaiXetDuyet is "PENDING" or "REJECTED" or "REQUIRES_UPDATE";
        if (existing != null && !resubmitting)
        {
            Require(existing.TrangThaiTaiKhoan == "ACTIVE", "Tài khoản người bán đang bị khóa hoặc vô hiệu hóa.", 403);
            return await Token(existing.MaNguoiBan, existing.TaiKhoan, existing.HoVaTen, existing.Email, "Seller", existing.TrangThaiXetDuyet, existing.LyDoTuChoi);
        }

        var email = r.Email.Trim();
        var phone = r.PhoneNumber.Trim();
        var citizenId = r.CitizenId.Trim();
        // Older clients omit FullName. New web applications submit the legal name separately from the buyer nickname.
        var fullName = r.FullName == null ? existing?.HoVaTen ?? buyer.HoVaTen : r.FullName.Trim();
        Require(fullName.Length is >= 2 and <= 100 && fullName.Any(char.IsLetter), "Vui lòng nhập họ tên thật theo CCCD, từ 2 đến 100 ký tự.");
        Require(!string.IsNullOrWhiteSpace(email) && !string.IsNullOrWhiteSpace(phone) && !string.IsNullOrWhiteSpace(citizenId), "Vui lòng nhập email, số điện thoại và CCCD.");
        var selfId = existing?.MaNguoiBan;
        Require(!await db.NguoiBan.AnyAsync(x => x.Email == email && x.MaNguoiBan != selfId, ct), "Email này đã được dùng để đăng ký một tài khoản người bán khác.", 409);
        Require(!await db.NguoiBan.AnyAsync(x => x.SDT == phone && x.MaNguoiBan != selfId, ct), "Số điện thoại này đã được dùng để đăng ký một tài khoản người bán khác.", 409);
        Require(!await db.NguoiBan.AnyAsync(x => x.CCCD == citizenId && x.MaNguoiBan != selfId, ct), "Số CCCD này đã được dùng để đăng ký một tài khoản người bán khác.", 409);

        if (resubmitting)
        {
            Require(existing!.TrangThaiTaiKhoan == "ACTIVE", "Tài khoản người bán đang bị khóa hoặc vô hiệu hóa.", 403);
            existing.Email = email;
            existing.HoVaTen = fullName;
            existing.SDT = phone;
            existing.CCCD = citizenId;
            existing.AnhCCCDMatTruoc = string.IsNullOrWhiteSpace(r.FrontImage) ? existing.AnhCCCDMatTruoc : r.FrontImage;
            existing.AnhCCCDMatSau = string.IsNullOrWhiteSpace(r.BackImage) ? existing.AnhCCCDMatSau : r.BackImage;
            existing.TrangThaiXetDuyet = "PENDING";
            existing.LyDoTuChoi = null;
            existing.MaNhanVienXetDuyet = null;
            existing.NgayXetDuyet = null;
            await db.SaveChangesAsync(ct);
            return await Token(existing.MaNguoiBan, existing.TaiKhoan, existing.HoVaTen, existing.Email, "Seller");
        }

        var u = new NguoiBan
        {
            TaiKhoan = buyer.TaiKhoan,
            HoVaTen = fullName,
            Email = email,
            SDT = phone,
            CCCD = citizenId,
            MatKhauHash = buyer.MatKhauHash,
            AnhCCCDMatTruoc = r.FrontImage,
            AnhCCCDMatSau = r.BackImage,
            TrangThaiTaiKhoan = "ACTIVE",
            TrangThaiXetDuyet = "PENDING"
        };
        db.NguoiBan.Add(u);
        await db.SaveChangesAsync(ct);
        return await Token(u.MaNguoiBan, u.TaiKhoan, u.HoVaTen, u.Email, "Seller");
    }

    public async Task<object> SellerSession(RequestActor actor, CancellationToken ct)
    {
        var buyer = await db.NguoiMua.SingleAsync(x => x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE", ct);
        var seller = await db.NguoiBan.SingleOrDefaultAsync(x => x.TaiKhoan == buyer.TaiKhoan && x.TrangThaiTaiKhoan == "ACTIVE", ct);
        Require(seller != null, "Kênh người bán chưa được đăng ký.", 404);
        return await Token(seller!.MaNguoiBan, seller.TaiKhoan, seller.HoVaTen, seller.Email, "Seller", seller.TrangThaiXetDuyet, seller.LyDoTuChoi);
    }

    public async Task<object> RegisterBuyer(RegisterBuyerRequest r, CancellationToken ct)
    {
        Require(!string.IsNullOrWhiteSpace(r.Username) && !string.IsNullOrWhiteSpace(r.FullName), "Username and full name are required.");
        Require(r.Password.Length >= 8 && Encoding.UTF8.GetByteCount(r.Password) <= 72, "Password must contain at least 8 characters and not exceed 72 UTF-8 bytes.");
        var username = UsernameRules.Normalize(r.Username);
        Require(UsernameRules.Error(username, true) == null, UsernameRules.Error(username, true) ?? "Invalid username.");
        var email = r.Email.Trim();
        var phone = r.PhoneNumber.Trim();
        Require(!await db.NguoiMua.AnyAsync(x => x.TaiKhoan == username, ct), "Tên đăng nhập này đã được sử dụng.", 409);
        Require(!await db.NguoiMua.AnyAsync(x => x.Email == email, ct), "Email này đã được sử dụng để đăng ký một tài khoản khác.", 409);
        Require(!await db.NguoiMua.AnyAsync(x => x.SDT == phone, ct), "Số điện thoại này đã được sử dụng để đăng ký một tài khoản khác.", 409);
        var buyer = new NguoiMua { TaiKhoan = username, HoVaTen = r.FullName.Trim(), Email = email, SDT = phone, MatKhauHash = BCrypt.Net.BCrypt.HashPassword(r.Password), TrangThai = "ACTIVE" };
        db.NguoiMua.Add(buyer);
        await db.SaveChangesAsync(ct);
        return new { message = "Đăng ký thành công. Vui lòng đăng nhập.", userId = buyer.MaNguoiMua, role = "Buyer" };
    }

    public void Logout(RequestActor user)
    {
        Require(user.TokenId != null && user.TokenExpiresAt != null, "Invalid token.", 401);
        revoked.Revoke(user.TokenId!, user.TokenExpiresAt!.Value);
    }
}
