using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Staff,Admin"), Route("api/platform-ledger")]
public sealed class PlatformLedgerController(IPlatformLedgerService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> List([FromQuery] PlatformLedgerQuery q, CancellationToken ct) => await service.List(Actor, q, ct);

    [HttpGet("{id:long}")]
    public async Task<object> Detail(long id, CancellationToken ct) => await service.Detail(Actor, id, ct);
}
