using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Staff,Admin"), Route("api/admin/violations")]
public sealed class ViolationsController(IViolationService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get(CancellationToken ct) => await service.Get(Actor, ct);

    [HttpPatch("{maCuaHang:int}"), Authorize(Roles = "Admin")]
    public async Task<IActionResult> Apply(int maCuaHang, ViolationApplyRequest r, CancellationToken ct)
    {
        await service.Apply(Actor, maCuaHang, r, ct);
        return NoContent();
    }

    [HttpPost("{maCuaHang:int}/unlock"), Authorize(Roles = "Admin")]
    public async Task<IActionResult> Unlock(int maCuaHang, CancellationToken ct)
    {
        await service.Unlock(Actor, maCuaHang, ct);
        return NoContent();
    }
}
