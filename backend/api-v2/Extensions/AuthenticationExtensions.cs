using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Text;
namespace StillGood.Api.V2.Extensions;

public static class AuthenticationExtensions
{
    public static IServiceCollection AddMarketplaceAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        var jwt = configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
        if (Encoding.UTF8.GetByteCount(jwt.SecretKey) < 32)
            throw new InvalidOperationException("Configure JwtOptions:SecretKey (at least 32 UTF-8 bytes) using environment variables or user-secrets.");
        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
        {
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidateAudience = true,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                ValidIssuer = jwt.Issuer,
                ValidAudience = jwt.Audience,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SecretKey)),
                ClockSkew = TimeSpan.Zero
            };
            options.Events = new JwtBearerEvents
            {
                OnMessageReceived = context =>
                {
                    var accessToken = context.Request.Query["access_token"];
                    if (!string.IsNullOrEmpty(accessToken) &&
                        (context.HttpContext.Request.Path.StartsWithSegments("/hubs") ||
                         context.HttpContext.Request.Path.StartsWithSegments("/api/files") ||
                         context.HttpContext.Request.Path.StartsWithSegments("/api/shipping/proofs")))
                    {
                        context.Token = accessToken;
                    }
                    return Task.CompletedTask;
                },
                OnTokenValidated = async context =>
                {
                    var revoked = context.HttpContext.RequestServices.GetRequiredService<TokenRevocations>();
                    if (revoked.Contains(context.Principal!.FindFirst("jti")?.Value))
                    {
                        context.Fail("Token revoked.");
                        return;
                    }
                    var accounts = context.HttpContext.RequestServices.GetRequiredService<IAccountService>();
                    if (Guid.TryParse(context.Principal!.FindFirst("sid")?.Value, out var sessionId))
                    {
                        var db = context.HttpContext.RequestServices.GetRequiredService<V2DbContext>();
                        var session = await db.AuthSessions.FindAsync(new object[] { sessionId }, context.HttpContext.RequestAborted);
                        if (session == null || !AuthSessionService.IsValid(session, DateTime.UtcNow))
                        {
                            context.Fail("Session revoked or expired.");
                            return;
                        }
                        if (session.LastUsedAt < DateTime.UtcNow.AddMinutes(-5))
                            await db.AuthSessions.Where(s => s.Id == sessionId && !s.Revoked)
                                .ExecuteUpdateAsync(update => update.SetProperty(s => s.LastUsedAt, DateTime.UtcNow), context.HttpContext.RequestAborted);
                    }
                    if (!await accounts.IsAccountActive(CurrentUser.From(context.Principal!), context.HttpContext.RequestAborted))
                        context.Fail("Account disabled.");
                }
            };
        });
        services.AddAuthorization();
        return services;
    }
}

