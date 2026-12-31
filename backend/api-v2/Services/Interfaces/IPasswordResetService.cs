namespace StillGood.Api.V2.Services.Interfaces;

public interface IPasswordResetService
{
    Task Reset(ResetPasswordRequest request, CancellationToken ct);
}
