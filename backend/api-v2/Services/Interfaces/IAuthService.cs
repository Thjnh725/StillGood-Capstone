namespace StillGood.Api.V2.Services.Interfaces;

public interface IAuthService
{
    Task<object> Login(LoginRequest request, string role, CancellationToken ct);
    Task<object> RegisterBuyer(RegisterBuyerRequest r, CancellationToken ct);
    Task<object> RegisterSeller(RequestActor actor, RegisterSellerRequest r, CancellationToken ct);
    Task<object> SellerSession(RequestActor actor, CancellationToken ct);
    void Logout(RequestActor user);
}

