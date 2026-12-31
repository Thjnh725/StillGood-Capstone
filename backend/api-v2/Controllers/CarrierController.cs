using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
namespace StillGood.Api.V2.Controllers;

// Carrier-system API (webhook v2). No user token: every request is signed with the carrier's own secret, see
// CarrierRequestVerifier. A carrier can only touch its own shipments, and only through the same workflow actions a
// shipper uses, so a webhook can never skip a step, go backwards or complete a parcel that has no proof.
[ApiController, AllowAnonymous, Route("api/shipping/carrier")]
public sealed class CarrierController(CarrierRequestVerifier verifier, IShippingWorkflowService workflow, V2DbContext db) : ControllerBase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public sealed record CarrierEvent(string MaVanDon, string Action, int? ShipperId = null, string? FailureReason = null,
        string? Note = null, DateTime? RescheduleAt = null, bool CodConfirmed = false, bool ProofBypass = false);

    // The carrier reports that a shipper did something (or, for ASSIGN, which shipper takes the parcel).
    [HttpPost("events")]
    public async Task<IActionResult> Event(CancellationToken ct)
    {
        var v = await verifier.Verify(Request, ct);
        CarrierEvent? e;
        try
        {
            e = JsonSerializer.Deserialize<CarrierEvent>(v.Body, Json);
        }
        catch (JsonException)
        {
            throw new ApiException(400, "Nội dung không hợp lệ.", "INVALID_BODY");
        }
        Guard.Require(e is { MaVanDon.Length: > 0, Action.Length: > 0 }, "Thiếu mã vận đơn hoặc hành động.", 400, "INVALID_BODY");
        var actor = new ShipmentActor(v.Simulated ? "SIMULATOR" : "CARRIER", 0, v.Carrier.MaDVVC);
        var result = await workflow.Execute(new ShipmentCommand(e!.Action, e.MaVanDon, actor, v.EventId, e.ShipperId, e.FailureReason, e.Note,
            e.RescheduleAt, e.CodConfirmed, e.ProofBypass && v.Simulated), ct);
        return Ok(new { result.Shipment, result.Duplicate });
    }

    // Read-only, signed (empty body): the carrier asks what it has to do, so it never has to keep its own truth.
    [HttpGet("shipments")]
    public async Task<IActionResult> Shipments(CancellationToken ct)
    {
        var v = await verifier.Verify(Request, ct);
        var list = await db.DonGiaoTanNoi.AsNoTracking()
            .Where(d => d.MaDVVC == v.Carrier.MaDVVC && d.PhienBanQuyTrinh == 2 && d.MaVanDon != null
                        && d.TrangThaiVanChuyen != ShipmentStatus.WaitingAssignment && d.TrangThaiVanChuyen != ShipmentStatus.Delivered
                        && d.TrangThaiVanChuyen != ShipmentStatus.Returned && d.TrangThaiVanChuyen != ShipmentStatus.Cancelled)
            .OrderBy(d => d.ThoiGianSanSang)
            .Select(d => new { d.MaVanDon, trangThai = d.TrangThaiVanChuyen, d.MaShipper, d.SoLanGiao, d.SoTienCOD, d.LoaiDichVu })
            .Take(200).ToListAsync(ct);
        return Ok(list.Select(d => new { d.MaVanDon, d.trangThai, d.MaShipper, d.SoLanGiao, d.SoTienCOD, d.LoaiDichVu, allowedActions = ShipmentStateMachine.Allowed(d.trangThai) }));
    }

    [HttpGet("shippers")]
    public async Task<IActionResult> Shippers(CancellationToken ct)
    {
        var v = await verifier.Verify(Request, ct);
        return Ok(await db.NguoiGiaoHang.AsNoTracking().Where(x => x.MaDVVC == v.Carrier.MaDVVC && x.TrangThaiTaiKhoan == "ACTIVE")
            .OrderBy(x => x.MaShipper).Select(x => new { x.MaShipper, x.HoTen, x.TrangThaiLamViec }).ToListAsync(ct));
    }
}
