using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.DTOs.Shipping;
namespace StillGood.Api.V2.Controllers;

// The shipper's own API. The identity always comes from the token; the body only names an action.
[ApiController, Authorize(Roles = "Shipper"), Route("api/shipper")]
public sealed class ShipperController(IShipperPortalService portal, IShippingWorkflowService workflow, IDeliveryProofService proofs) : ApiControllerBase
{
    [HttpGet("me")]
    public Task<object> Me(CancellationToken ct) => portal.Me(Actor, ct);

    [HttpPut("work-status")]
    public Task<object> WorkStatus(WorkStatusRequest r, CancellationToken ct) => portal.SetWorkStatus(Actor, r.TrangThai, ct);

    [HttpGet("shipments")]
    public Task<object> List([FromQuery] string tab = "pickup", CancellationToken ct = default) => portal.List(Actor, tab, ct);

    [HttpGet("shipments/{maVanDon}")]
    public Task<object> Detail(string maVanDon, CancellationToken ct) => portal.Detail(Actor, maVanDon, ct);

    // Actions a shipper may send. Anything else (MARK_READY, CANCEL, COMPLETE_RETURN) has its own authorised path.
    private static readonly string[] ShipperActions =
    [
        ShipmentAction.Accept, ShipmentAction.Pickup, ShipmentAction.StartTransit, ShipmentAction.StartDelivery,
        ShipmentAction.CompleteDelivery, ShipmentAction.FailDelivery, ShipmentAction.Reschedule,
        ShipmentAction.StartReturn, ShipmentAction.ArriveReturn,
    ];

    // The photo of the handover. The server checks size, type and the real image signature and picks the storage key.
    [HttpPost("shipments/{maVanDon}/proof"), RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<object> UploadProof(string maVanDon, IFormFile file, [FromForm] DateTime? capturedAt, CancellationToken ct)
    {
        Guard.Require(file.Length <= DeliveryProofService.MaxBytes, "Ảnh quá lớn (tối đa 5MB).", 413, "FILE_TOO_LARGE");
        await using var ms = new MemoryStream();
        await file.CopyToAsync(ms, ct);
        return await proofs.Upload(Actor, maVanDon, ms.ToArray(), file.ContentType, capturedAt, ct);
    }

    [HttpDelete("shipments/{maVanDon}/proof/{proofId:long}")]
    public async Task<IActionResult> RemoveProof(string maVanDon, long proofId, CancellationToken ct)
    {
        await proofs.Remove(Actor, maVanDon, proofId, ct);
        return NoContent();
    }

    [HttpPost("shipments/{maVanDon}/actions")]
    public async Task<IActionResult> Act(string maVanDon, ShipmentActionRequest r, [FromHeader(Name = "Idempotency-Key")] string? key, CancellationToken ct)
    {
        Guard.Require(ShipperActions.Contains(r.Action), "Hành động không hợp lệ.", 400, "UNKNOWN_ACTION");
        var eventId = IdempotencyKey.Parse(key);
        var result = await workflow.Execute(new ShipmentCommand(r.Action, maVanDon, new ShipmentActor("SHIPPER", Actor.Id), eventId,
            FailureReason: r.FailureReason, Note: r.Note, RescheduleAt: r.RescheduleAt, CodConfirmed: r.CodConfirmed), ct);
        return Ok(new { result.Shipment, result.Duplicate });
    }
}

public static class IdempotencyKey
{
    // The client generates one key per user action and re-sends the same key when it retries.
    public static Guid? Parse(string? key)
    {
        if (string.IsNullOrWhiteSpace(key))
            return null;
        return Guid.TryParse(key, out var g) ? g : throw new ApiException(400, "Idempotency-Key phải là GUID.", "INVALID_IDEMPOTENCY_KEY");
    }
}

// Dispatcher (a shipper with LaDieuPhoi) and admin: assign parcels and see the shippers.
[ApiController, Authorize(Roles = "Shipper,Admin"), Route("api/dispatch")]
public sealed class DispatchController(IShipperPortalService portal, IShippingWorkflowService workflow) : ApiControllerBase
{
    [HttpGet("shippers")]
    public Task<object> Shippers([FromQuery] int? carrierId, CancellationToken ct) => portal.Shippers(Actor, carrierId, ct);

    [HttpGet("queue")]
    public Task<object> Queue([FromQuery] int? carrierId, CancellationToken ct) => portal.DispatchQueue(Actor, carrierId, ct);

    [HttpPost("shipments/{maVanDon}/assign")]
    public async Task<IActionResult> Assign(string maVanDon, AssignShipperRequest r, [FromHeader(Name = "Idempotency-Key")] string? key, CancellationToken ct)
    {
        var actor = Actor.Role == "Admin" ? new ShipmentActor("ADMIN", Actor.Id) : new ShipmentActor("SHIPPER", Actor.Id);
        var result = await workflow.Execute(new ShipmentCommand(ShipmentAction.Assign, maVanDon, actor, IdempotencyKey.Parse(key), ShipperId: r.ShipperId), ct);
        return Ok(new { result.Shipment, result.Duplicate });
    }
}

// Shipper account management is an admin job.
[ApiController, Authorize(Roles = "Admin"), Route("api/admin/shippers")]
public sealed class AdminShippersController(IShipperPortalService portal) : ApiControllerBase
{
    [HttpGet]
    public Task<object> List([FromQuery] int? carrierId, CancellationToken ct) => portal.Shippers(Actor, carrierId, ct);

    [HttpGet("{id:int}")]
    public Task<object> Detail(int id, CancellationToken ct) => portal.ShipperDetail(Actor, id, ct);

    [HttpPost]
    public Task<object> Create(CreateShipperRequest r, CancellationToken ct) => portal.CreateShipper(Actor, r, ct);

    [HttpPut("{id:int}/status")]
    public Task<object> SetStatus(int id, SetShipperStatusRequest r, CancellationToken ct) => portal.SetShipperStatus(Actor, id, r.TrangThai, ct);
}
