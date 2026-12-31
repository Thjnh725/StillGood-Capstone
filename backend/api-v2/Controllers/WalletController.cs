using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/wallet")]
public sealed class WalletController(IWalletService service, IAuthSessionService sessions) : ApiControllerBase
{
    [HttpGet, Authorize(Roles = "Seller")]
    public async Task<object> Get(CancellationToken ct, [FromQuery] int? storeId = null) => await service.Get(Actor, ct, storeId);

    [HttpPost("withdrawals"), Authorize(Roles = "Seller")]
    public async Task<RutTien> RequestWithdraw(WithdrawRequest r, CancellationToken ct)
    {
        await sessions.RequireRecentAuthentication(ct);
        return await service.RequestWithdraw(Actor, r, ct);
    }

    [HttpGet("admin/withdrawals"), Authorize(Roles = "Staff,Admin")]
    public async Task<object> AdminWithdrawals(CancellationToken ct) => await service.AdminWithdrawals(Actor, ct);

    [HttpGet("admin/withdrawals/page"), Authorize(Roles = "Staff,Admin")]
    public Task<object> AdminWithdrawalsPage([FromQuery] string status = "ALL", [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10, CancellationToken ct = default) => service.AdminWithdrawalsPage(Actor, status, page, pageSize, ct);

    [HttpPatch("admin/withdrawals/{id:int}"), Authorize(Roles = "Staff,Admin")]
    public async Task<IActionResult> DecideWithdraw(int id, WithdrawDecisionRequest r, CancellationToken ct)
    {
        await service.DecideWithdraw(Actor, id, r, ct);
        return NoContent();
    }
}
