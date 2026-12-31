using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
namespace StillGood.Api.V2.Services.Implementations;

// The two shipment changes that are triggered from INSIDE the order flows (a seller marks the goods ready, an order is
// cancelled). They run in the caller's transaction and are kept here, free of any dependency on OrderService, so the
// order code and the shipping workflow never depend on each other in a cycle.
public static class ShipmentOps
{
    private static LichSuVanChuyen History(DonGiaoTanNoi d, string from, string status, string actorType, int? actorId, string note, DateTime now) => new()
    {
        MaDonHang = d.MaDonHang,
        TrangThai = status,
        TrangThaiCu = from,
        LoaiNguoiThucHien = actorType,
        MaNguoiThucHien = actorId,
        GhiChu = note,
        ThoiGian = now,
    };

    // WAITING_ASSIGNMENT -> READY_FOR_PICKUP. Needs a carrier, because the shipment is about to enter that carrier's
    // pickup queue. Shipments on the original workflow (version 1) are left exactly as they were.
    public static async Task MarkReady(V2DbContext db, int orderId, DateTime now, CancellationToken ct)
    {
        var d = await db.DonGiaoTanNoi.SingleOrDefaultAsync(x => x.MaDonHang == orderId, ct);
        if (d == null || d.PhienBanQuyTrinh != 2)
            return;
        Guard.Require(d.MaDVVC != null, "Chưa có đơn vị vận chuyển cho đơn này. Hãy chọn đơn vị vận chuyển trước khi báo hàng sẵn sàng.", 409, "CARRIER_NOT_SELECTED");
        Guard.Require(ShipmentStateMachine.TryTransition(d.TrangThaiVanChuyen, ShipmentAction.MarkReady, out var next),
            $"Vận đơn đang ở trạng thái {d.TrangThaiVanChuyen}, không thể báo sẵn sàng.", 409, "ILLEGAL_TRANSITION");
        var from = d.TrangThaiVanChuyen;
        d.TrangThaiVanChuyen = next;
        d.ThoiGianSanSang = now;
        db.LichSuVanChuyen.Add(History(d, from, next, "SELLER", null, "Người bán đã chuẩn bị xong hàng, chờ đơn vị vận chuyển lấy hàng.", now));
        // The carrier hears about the shipment once the order is committed (outbox), never during the transaction.
        await QueueOnce(db, "CARRIER_REGISTER", orderId, now, ct);
    }

    // Queues one outbox event. There is NO "does it exist?" read first: under Serializable that read takes a range lock
    // which two concurrent transactions then both try to insert into, and they deadlock. The unique index
    // UX_HTD_LoaiDon (Loai, MaDonHang) is the guard instead. Hitting it means the very same logical event is already
    // queued, which is a success, not an error. Only that index is treated this way; every other failure is rethrown.
    // (A duplicate-key error ends just this statement; the surrounding transaction stays usable.)
    internal static async Task<bool> QueueOnce(V2DbContext db, string kind, int orderId, DateTime now, CancellationToken ct)
    {
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"INSERT INTO dbo.HopThuDiVanChuyen (Loai, MaDonHang, TrangThai, SoLanThu, LanThuTiepTheo, CreatedAt) VALUES ({kind}, {orderId}, N'PENDING', 0, {now}, {now})", ct);
            return true;
        }
        catch (Exception ex) when (IsOutboxDuplicate(ex))
        {
            return false;
        }
    }

    public static bool IsOutboxDuplicate(Exception? exception)
    {
        for (var e = exception; e != null; e = e.InnerException)
            if (e is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 } sql && sql.Message.Contains("UX_HTD_LoaiDon", StringComparison.OrdinalIgnoreCase))
                return true;
        return false;
    }

    // Any shipment that has not been picked up yet is closed when its order is cancelled (for every cancel path).
    // After CANCELLED the workflow accepts nothing further, so an order can never be CANCELLED with a shipment that
    // goes on to be DELIVERED. A shipment already on the road is left alone (the order rules do not allow cancelling it).
    public static async Task CancelForOrder(V2DbContext db, int orderId, string reason, DateTime now, CancellationToken ct)
    {
        var d = await db.DonGiaoTanNoi.SingleOrDefaultAsync(x => x.MaDonHang == orderId, ct);
        if (d == null || !ShipmentStateMachine.TryTransition(d.TrangThaiVanChuyen, ShipmentAction.Cancel, out var next))
            return;
        var from = d.TrangThaiVanChuyen;
        d.TrangThaiVanChuyen = next;
        db.LichSuVanChuyen.Add(History(d, from, next, "SYSTEM", null, "Đơn hàng đã bị hủy; vận đơn được đóng.", now));
        var register = await db.HopThuDiVanChuyen.SingleOrDefaultAsync(x => x.Loai == "CARRIER_REGISTER" && x.MaDonHang == orderId, ct);
        if (register is { TrangThai: "PENDING" })
        {
            // The carrier was never told about this shipment: just make sure it never will be.
            register.TrangThai = "FAILED";
            register.LoiCuoi = "Huỷ trước khi gửi cho đơn vị vận chuyển.";
        }
        else if (register is { TrangThai: "SENT" })
            await QueueOnce(db, "CARRIER_CANCEL", orderId, now, ct);
    }
}
