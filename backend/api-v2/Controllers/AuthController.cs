using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/auth")]
public sealed class AuthController(IAuthService service, IAuthSessionService sessions) : ApiControllerBase
{
    [HttpPost("login"), AllowAnonymous]
    public Task<object> Login([FromQuery] string role, LoginRequest r, CancellationToken ct)
    {
        HttpContext.Items["auth:remember"] = r.RememberMe;
        return service.Login(r, role, ct);
    }

    [HttpPost("refresh"), AllowAnonymous]
    public Task<object> Refresh(CancellationToken ct) => sessions.Refresh(ct);

    public sealed record ReauthenticateRequest([System.ComponentModel.DataAnnotations.Required,
        System.ComponentModel.DataAnnotations.MaxLength(72)] string Password);

    [HttpPost("reauthenticate"), Authorize(Roles = "Buyer,Seller")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("password-reset")]
    public Task<object> Reauthenticate(ReauthenticateRequest r, CancellationToken ct) => sessions.Reauthenticate(r.Password, ct);

    [HttpPost("register/buyer"), AllowAnonymous]
    public Task<object> Buyer(RegisterBuyerRequest r, CancellationToken ct) => service.RegisterBuyer(r, ct);

    [HttpPost("register/seller"), Authorize(Roles = "Buyer")]
    public Task<object> Seller(RegisterSellerRequest r, CancellationToken ct) => service.RegisterSeller(Actor, r, ct);

    [HttpPost("seller-session"), Authorize(Roles = "Buyer")]
    public Task<object> SellerSession(CancellationToken ct) => service.SellerSession(Actor, ct);

    [HttpPost("logout"), AllowAnonymous]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        await sessions.Logout(ct);
        if (User.Identity?.IsAuthenticated == true) service.Logout(Actor);
        return NoContent();
    }

}

