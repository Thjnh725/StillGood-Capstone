using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Staff,Admin"), Route("api/admin")]
public sealed class ApprovalsController(IApprovalService service) : ApiControllerBase
{
    [HttpGet("overview")]
    public async Task<object> Overview(CancellationToken ct) => await service.Overview(Actor, ct);

    [HttpGet("stores-finance")]
    public async Task<object> StoreFinance(CancellationToken ct) => await service.StoreFinance(Actor, ct);

    [HttpGet("sellers")]
    public async Task<object> Sellers(CancellationToken ct) => await service.Sellers(Actor, ct);

    [HttpPatch("sellers/{id:int}/approval")]
    public async Task<IActionResult> Seller(int id, StatusRequest r, CancellationToken ct)
    {
        await service.Seller(Actor, id, r, ct);
        return NoContent();
    }

    [HttpGet("stores")]
    public async Task<object> Stores(CancellationToken ct) => await service.Stores(Actor, ct);

    [HttpPatch("stores/{id:int}/approval")]
    public async Task<IActionResult> Store(int id, StatusRequest r, CancellationToken ct)
    {
        await service.Store(Actor, id, r, ct);
        return NoContent();
    }

}

