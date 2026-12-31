using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Seller"), Route("api/inventory")]
public sealed class InventoryController(IInventoryService service) : ApiControllerBase
{
    [HttpGet("alerts")]
    public async Task<object> Alerts(CancellationToken ct) => await service.Alerts(Actor, ct);

    [HttpPost("scan")]
    public async Task<object> Scan(CancellationToken ct) => await service.Scan(Actor, ct);

    [HttpPost("lots/{id:int}/dispose")]
    public async Task<object> Dispose(int id, DisposalRequest r, CancellationToken ct) => await service.Dispose(Actor, id, r, ct);

}

