using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/shipping")]
public sealed class ShippingController(IShippingService service, IOrderService orders, IShipperPortalService portal, IShippingWorkflowService workflow, IDeliveryProofService proofs, IConfiguration configuration) : ApiControllerBase
{
    [HttpGet("evaluation-capabilities"), Authorize(Roles = "Buyer")]
    public object EvaluationCapabilities() => new { Supported = true, Mode = StillGood.Api.V2.Domain.Shipping.FulfillmentRollout.Read(configuration).Mode };
    [HttpGet("methods")]
    public object Methods() => service.Methods();

    [HttpPost("evaluate"), Authorize(Roles = "Buyer")]
    public Task<ShippingEvaluationResponse> Evaluate(ShippingEvaluationRequest request, CancellationToken ct) => service.Evaluate(Actor, request, ct);

    [HttpGet("carriers")]
    public async Task<object> Carriers(CancellationToken ct) => await service.Carriers(Actor, ct);

    [HttpGet("admin/carriers"), Authorize(Roles = "Admin")]
    public async Task<object> AdminCarriers(CancellationToken ct) => await service.AdminCarriers(Actor, ct);

    [HttpPost("admin/carriers"), Authorize(Roles = "Admin")]
    public Task<DonViVanChuyen> CreateCarrier(CarrierRequest r, CancellationToken ct) => service.CreateCarrier(Actor, r, ct);

    [HttpPut("admin/carriers/{id:int}"), Authorize(Roles = "Admin")]
    public Task<DonViVanChuyen> UpdateCarrier(int id, CarrierRequest r, CancellationToken ct) => service.UpdateCarrier(Actor, id, r, ct);

    [HttpGet("orders/{id:int}/tracking")]
    public async Task<object> Tracking(int id, CancellationToken ct) => await service.Tracking(Actor, id, ct);

    // The shipment of an order as buyer / seller / admin see it (shipper, attempts, COD, next actions; no private notes).
    [HttpGet("orders/{id:int}/shipment")]
    public Task<object> OrderShipment(int id, CancellationToken ct) => portal.OrderShipment(Actor, id, ct);

    // The shop confirms that the returned parcel is physically back. No refund, restock or voucher change happens here.
    [HttpPost("orders/{id:int}/return/confirm"), Authorize(Roles = "Seller")]
    public async Task<IActionResult> ConfirmReturn(int id, [FromHeader(Name = "Idempotency-Key")] string? key, CancellationToken ct)
    {
        var code = await portal.ShipmentCodeForSeller(Actor, id, ct);
        var r = await workflow.Execute(new(Domain.Shipping.ShipmentAction.CompleteReturn, code, new("SELLER", Actor.Id), IdempotencyKey.Parse(key)), ct);
        return Ok(new { r.Shipment, r.Duplicate });
    }

    // Proof-of-delivery photo: only the buyer of the order, the shop, the assigned shipper and admin/staff may open it.
    [HttpGet("proofs/{id:long}")]
    public async Task<IActionResult> Proof(long id, CancellationToken ct)
    {
        var file = await proofs.Open(Actor, id, ct);
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(file.Content, file.ContentType);
    }

    [HttpPost("calculate-fee"), Authorize(Roles = "Buyer")]
    public Task<ShippingFeeResponse> CalculateFee(ShippingFeeRequest r, CancellationToken ct) => service.CalculateFee(Actor, r, ct);

    [HttpPost("shipments"), Authorize(Roles = "Seller")]
    public Task<DonGiaoTanNoi> CreateShipment(ShipmentRequest r, CancellationToken ct) => service.CreateShipment(Actor, r, ct);

    [HttpPost("webhook"), AllowAnonymous]
    public async Task<IActionResult> Webhook(ShippingWebhookRequest r, CancellationToken ct)
    {
        var orderId = await service.Webhook(r, ct);
        // The carrier's own delivery confirmation is what actually completes a DELIVERY
        // order — see OrderService.CompleteFromDelivery for why this can't be a seller click.
        if (r.TrangThai == "DELIVERED")
            await orders.CompleteFromDelivery(orderId, ct);
        return NoContent();
    }

}

