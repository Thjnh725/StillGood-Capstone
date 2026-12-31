using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/profile")]
public sealed class ProfileController(IProfileService service) : ApiControllerBase
{
    [HttpGet]
    public Task<object> Get(CancellationToken ct) => service.Profile(Actor, ct);

    [HttpPut]
    public async Task<IActionResult> Update(ProfileRequest r, CancellationToken ct)
    {
        await service.UpdateProfile(Actor, r, ct);
        return NoContent();
    }

    [HttpPut("password")]
    public async Task<IActionResult> Password(PasswordRequest r, CancellationToken ct)
    {
        await service.ChangePassword(Actor, r, ct);
        return NoContent();
    }

}

