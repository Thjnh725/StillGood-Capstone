namespace StillGood.Api.V2.Services.Interfaces;

public interface IAccountService
{
    Task<bool> IsAccountActive(RequestActor user, CancellationToken ct);
}

