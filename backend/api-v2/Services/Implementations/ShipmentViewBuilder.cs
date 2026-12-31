using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
namespace StillGood.Api.V2.Services.Implementations;

// The one shape in which a shipment leaves the API for buyers, sellers, shippers and admins. It never carries the
// shipper's private notes, storage keys or hashes; the UI gets the actions it may offer next, not statuses to set.
public static class ShipmentViewBuilder
{
    public static string MaskPhone(string? phone) =>
        string.IsNullOrEmpty(phone) || phone.Length < 7 ? "" : phone[..4] + new string('*', phone.Length - 7) + phone[^3..];

    public static async Task<object> Build(V2DbContext db, int orderId, CancellationToken ct, bool maskShipperPhone = false)
    {
        var d = await db.DonGiaoTanNoi.AsNoTracking().SingleAsync(x => x.MaDonHang == orderId, ct);
        var order = await db.DonHang.AsNoTracking().Where(x => x.MaDonHang == orderId)
            .Select(x => new { x.TrangThaiDonHang, x.TrangThaiThanhToan }).SingleAsync(ct);
        var shipper = d.MaShipper == null ? null : await db.NguoiGiaoHang.AsNoTracking().Where(x => x.MaShipper == d.MaShipper)
            .Select(x => new { x.MaShipper, x.HoTen, x.SDT }).SingleOrDefaultAsync(ct);
        var attempts = await db.LanGiaoHang.AsNoTracking().Where(x => x.MaDonHang == orderId).OrderBy(x => x.SoLan)
            .Select(x => new { x.MaLanGiao, x.SoLan, x.BatDauLuc, x.KetThucLuc, x.KetQua, x.MaLyDo, x.HenGiaoLaiLuc }).ToListAsync(ct);
        var proofs = await db.BangChungGiaoHang.AsNoTracking().Where(x => x.MaDonHang == orderId).OrderBy(x => x.MaBangChung)
            .Select(x => new { x.MaBangChung, x.MaLanGiao, x.LoaiBangChung, x.TaiLenLuc }).ToListAsync(ct);
        // A buyer never receives the shipper's full number (privacy): only a masked form to recognise the person.
        if (maskShipperPhone && shipper != null)
            shipper = new { shipper.MaShipper, shipper.HoTen, SDT = MaskPhone(shipper.SDT) };
        var last = attempts.LastOrDefault();
        var hasProofForCurrent = last != null && proofs.Any(p => p.MaLanGiao == last.MaLanGiao);
        var returned = d.TrangThaiVanChuyen is ShipmentStatus.Returning or ShipmentStatus.Returned;
        return new
        {
            maDonHang = orderId,
            maVanDon = d.MaVanDon,
            phienBan = d.PhienBanQuyTrinh,
            trangThai = d.TrangThaiVanChuyen,
            trangThaiDon = order.TrangThaiDonHang,
            loaiDichVu = d.LoaiDichVu,
            maDVVC = d.MaDVVC,
            phiVanChuyen = d.PhiVanChuyen,
            soTienCOD = d.SoTienCOD,
            daThuCOD = d.DaThuCOD,
            soTienDaThu = d.SoTienDaThu,
            soLanGiao = d.SoLanGiao,
            lyDoGiaoThatBai = d.LyDoGiaoThatBai,
            thoiGianGiaoDuKien = d.ThoiGianGiaoDuKien,
            thoiGianGiaoThucTe = d.ThoiGianGiaoThucTe,
            thoiGianHenGiaoLai = d.ThoiGianHenGiaoLai,
            thoiGianHoanVe = d.ThoiGianHoanVe,
            thoiGianXacNhanNhanHoan = d.ThoiGianXacNhanNhanHoan,
            shipper,
            attempts = attempts.Select(a => new { a.MaLanGiao, a.SoLan, a.BatDauLuc, a.KetThucLuc, a.KetQua, maLyDo = a.MaLyDo, lyDo = a.MaLyDo == null ? null : DeliveryRules.ReasonLabel(a.MaLyDo), a.HenGiaoLaiLuc }),
            proofs,
            hasProofForCurrentAttempt = hasProofForCurrent,
            // Returned goods are NOT automatically refunded or restocked: someone has to look at them first.
            needsReturnInspection = d.TrangThaiVanChuyen == ShipmentStatus.Returning && d.ThoiGianHoanVe != null,
            returnRefundPending = returned && order.TrangThaiThanhToan == "PAID",
            allowedActions = ShipmentStateMachine.Allowed(d.TrangThaiVanChuyen)
                .Where(a => a is not ShipmentAction.MarkReady and not ShipmentAction.Cancel).ToList(),
        };
    }
}
