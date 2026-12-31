using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/auth"), AllowAnonymous, EnableRateLimiting("password-reset")]
public sealed class PasswordResetController(IPasswordResetService service) : ControllerBase
{
    [HttpPost("reset-password")]
    public async Task<object> Reset(ResetPasswordRequest request, CancellationToken ct)
    {
        await service.Reset(request, ct);
        return new { message = "Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới." };
    }
}
