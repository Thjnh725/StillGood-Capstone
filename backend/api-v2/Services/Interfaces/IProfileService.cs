namespace StillGood.Api.V2.Services.Interfaces;

public interface IProfileService
{
    Task<object> Profile(RequestActor user, CancellationToken ct);
    Task UpdateProfile(RequestActor user, ProfileRequest r, CancellationToken ct);
    Task ChangePassword(RequestActor user, PasswordRequest r, CancellationToken ct);
}

