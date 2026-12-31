using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/orders")]
public sealed class OrdersController(IOrderService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get([FromQuery] int page = 1, CancellationToken ct = default) => await service.Get(Actor, page, ct);

    [HttpGet("{id:int}")]
    public async Task<object> Detail(int id, CancellationToken ct) => await service.Detail(Actor, id, ct);

    [HttpPost("checkout"), Authorize(Roles = "Buyer")]
    public Task<object> Checkout(CheckoutRequest r, CancellationToken ct) => service.Checkout(Actor.Id, r, ct);

    [HttpGet("checkout/status/{key}"), Authorize(Roles = "Buyer")]
    public async Task<object> CheckoutStatus(string key, CancellationToken ct) =>
        await service.GetCheckoutStatusByRequestId(Actor.Id, key, ct);

    [HttpPost("payment-options"), Authorize(Roles = "Buyer")]
    public Task<object> PaymentOptions(PaymentOptionsRequest r, CancellationToken ct) => service.PaymentOptions(Actor.Id, r, ct);

    [HttpPatch("{id:int}/status"), Authorize(Roles = "Buyer,Seller")]
    public Task<DonHang> Status(int id, StatusRequest r, CancellationToken ct) => service.ChangeOrder(id, Actor.Id, Actor.IsInRole("Buyer"), r, ct);

    [HttpPost("pickup/verify"), Authorize(Roles = "Seller")]
    public Task<object> VerifyPickup(PickupVerifyRequest r, CancellationToken ct) => service.VerifyPickup(Actor.Id, r, ct);

    [HttpPost("{id:int}/pickup-confirm"), Authorize(Roles = "Seller")]
    public Task<DonHang> PickupConfirm(int id, PickupConfirmRequest r, CancellationToken ct) => service.ConfirmPickup(id, Actor.Id, r, ct);

    [HttpGet("{id:int}/reorder-preview"), Authorize(Roles = "Buyer")]
    public Task<object> ReorderPreview(int id, CancellationToken ct) => service.ReorderPreview(Actor.Id, id, ct);

    [HttpPost("{id:int}/reorder"), Authorize(Roles = "Buyer")]
    public Task<object> Reorder(int id, CancellationToken ct) => service.Reorder(Actor.Id, id, ct);

}

