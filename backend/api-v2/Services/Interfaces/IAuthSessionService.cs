namespace StillGood.Api.V2.Services.Interfaces;

public interface IAuthSessionService
{
    Task<object> Refresh(CancellationToken ct);
    Task Logout(CancellationToken ct);
    Task<object> Reauthenticate(string password, CancellationToken ct);
    Task RequireRecentAuthentication(CancellationToken ct);
}
