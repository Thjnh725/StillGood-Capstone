using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Seller"), Route("api/lots")]
public sealed class LotsController(ILotService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get([FromQuery] int productId, CancellationToken ct) => await service.Get(Actor, productId, ct);

    [HttpPost]
    public Task<LoSanPham> Create(LotRequest r, CancellationToken ct) => service.CreateLot(Actor.Id, r, ct);

    [HttpGet("{id:int}/location")]
    public Task<object> Location(int id, CancellationToken ct) => service.Location(Actor, id, ct);

    [HttpPut("{id:int}/price")]
    public Task<LotPrice> Price(int id, PriceRequest r, CancellationToken ct) => service.SetPrice(id, Actor.Id, r, ct);

    [HttpGet("{id:int}/price-history")]
    public async Task<object> History(int id, CancellationToken ct) => await service.History(Actor, id, ct);

    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> Status(int id, StatusRequest r, CancellationToken ct)
    {
        await service.Status(Actor, id, r, ct);
        return NoContent();
    }

}

