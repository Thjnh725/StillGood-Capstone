using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController]
public sealed class PickupSlotsController(IPickupSlotService service) : ApiControllerBase
{
    [HttpGet("api/stores/{id:int}/pickup-slots"), AllowAnonymous]
    public Task<object> Available(int id, [FromQuery] DateOnly? ngay, CancellationToken ct) =>
        service.Available(id, ngay ?? DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7)), ct);

    [HttpGet("api/seller/pickup-slots"), Authorize(Roles = "Seller")]
    public Task<object> List(CancellationToken ct) => service.SellerList(Actor, ct);

    [HttpPost("api/seller/pickup-slots"), Authorize(Roles = "Seller")]
    public Task<object> Create(PickupSlotRequest r, CancellationToken ct) => service.SellerCreate(Actor, r, ct);

    [HttpPatch("api/seller/pickup-slots/{id:int}"), Authorize(Roles = "Seller")]
    public Task<object> Update(int id, PickupSlotUpdateRequest r, CancellationToken ct) => service.SellerUpdate(Actor, id, r, ct);
}
