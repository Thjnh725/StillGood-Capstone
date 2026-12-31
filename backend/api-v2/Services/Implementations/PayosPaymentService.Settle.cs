using Microsoft.EntityFrameworkCore;
using System.Globalization;
using System.Text.Json;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;
public sealed partial class PayosPaymentService
{
    private async Task Settle(long code, long amount, string linkId, string reference, CancellationToken ct)
    {
        // Payment lock first, shared with buyer cancellation and expiry. Unknown signed
        // webhook samples are acknowledged without creating a transaction or order.
        var orderCode = code.ToString(CultureInfo.InvariantCulture);
        var candidate = await db.GiaoDichThanhToan.AsNoTracking().SingleOrDefaultAsync(p => p.PhuongThuc == "BANK_TRANSFER" && p.MaDonHangDoiTac == orderCode, ct);
        if (candidate == null) return;
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var payment = await Lock(candidate.MaNhomDonHang, ct) ?? throw new ApiException(404, "Transaction not found.");
        Guard.Require(IsPayos(payment) && payment.SoTien == amount, "Payment amount mismatch.", 409);
        var metadata = Metadata(payment);
        if (metadata.TryGetValue("paymentLinkId", out var savedId))
            Guard.Require(savedId.GetString() == linkId, "Payment link mismatch.", 409);
        Guard.Require(linkId.Length is > 0 and <= 100, "Invalid payment link.", 409);
        if (payment.TrangThai == "PAID") return;
        Guard.Require(payment.TrangThai is "PENDING" or "CANCELLED" or "EXPIRED" or "FAILED", "Invalid payment state.", 409);
        metadata["paymentLinkId"] = JsonSerializer.SerializeToElement(linkId);
        payment.RawResponse = JsonSerializer.Serialize(metadata);
        var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == payment.MaNhomDonHang, ct);
        var groupOrders = await db.DonHang.Where(x => x.MaNhomDonHang == payment.MaNhomDonHang).ToListAsync(ct);
        Guard.Require(group.TongThanhToan == payment.SoTien && groupOrders.Count > 0 && groupOrders.Sum(o => o.TongTien) == payment.SoTien, "Order amount mismatch.", 409);
        var newlyPayable = new List<DonHang>();
        var mustRefund = payment.TrangThai != "PENDING" || payment.ThoiGianHetHan <= DateTime.UtcNow || groupOrders.Any(x => x.TrangThaiDonHang != "PENDING_PAYMENT") || await (from d in db.ChiTietDonHang
                                                                                      join lot in db.LoSanPham on d.MaLo equals lot.MaLo
                                                                                      where db.DonHang.Any(o => o.MaDonHang == d.MaDonHang && o.MaNhomDonHang == payment.MaNhomDonHang) && (lot.HanSuDung <= DateTime.UtcNow || lot.LaGiaiCuuTrongNgay && lot.ThoiGianGiaiCuuKetThuc <= DateTime.UtcNow)
                                                                                      select lot.MaLo).AnyAsync(ct);
        if (mustRefund && payment.TrangThai == "PENDING")
            await orderService.CancelUnpaidGroup(payment.MaNhomDonHang, "Late payOS payment; refund reconciliation required", "EXPIRED", ct);
        payment.TrangThai = "PAID";
        payment.KhoiTaoDen = null;
        payment.KhoiTaoToken = null;
        payment.MaGiaoDichDoiTac = reference;
        payment.ThoiGianThanhToan = DateTime.UtcNow;
        group.TrangThaiThanhToan = "PAID";
        var refundOrderIds = groupOrders.Where(x => mustRefund && x.TrangThaiDonHang == "PENDING_PAYMENT").Select(x => x.MaDonHang).ToArray();
        var refundDetails = refundOrderIds.Length == 0 ? [] : await db.ChiTietDonHang
            .Where(x => refundOrderIds.Contains(x.MaDonHang)).OrderBy(x => x.MaLo).ToListAsync(ct);
        var refundDetailsByOrder = refundDetails.ToLookup(x => x.MaDonHang);
        var refundLots = await InventoryBatch.LoadTrackedLots(db, refundDetails.Select(x => x.MaLo), ct);
        foreach (var order in groupOrders)
        {
            order.TrangThaiThanhToan = "PAID";
            if (mustRefund && order.TrangThaiDonHang == "PENDING_PAYMENT")
            {
                foreach (var detail in refundDetailsByOrder[order.MaDonHang])
                {
                    var lot = refundLots[detail.MaLo];
                    Guard.Require(lot.SoLuongDaGiu >= detail.SoLuong, "Reservation mismatch.", 409);
                    lot.SoLuongDaGiu -= detail.SoLuong;
                    lot.SoLuongTon += detail.SoLuong;
                    if (lot.TrangThai == "SOLD_OUT")
                        lot.TrangThai = lot.HanSuDung > DateTime.UtcNow ? "ACTIVE" : "EXPIRED";
                }
                order.TrangThaiDonHang = "CANCELLED";
                await vouchers.ReleaseOrder(order.MaDonHang, ct);
                if (order.LoaiNhanHang == "DELIVERY")
                    await ShipmentOps.CancelForOrder(db, order.MaDonHang, "LATE_PAYMENT", DateTime.UtcNow, ct);
                db.LichSuDonHang.Add(new LichSuDonHang { MaDonHang = order.MaDonHang, TrangThaiCu = "PENDING_PAYMENT", TrangThaiMoi = "CANCELLED", NguoiThucHienLoai = "SYSTEM", GhiChu = "Late payOS payment; refund reconciliation required" });
                continue;
            }
            if (order.TrangThaiDonHang == "PENDING_PAYMENT")
            {
                newlyPayable.Add(order);
                order.TrangThaiDonHang = "PENDING_CONFIRMATION";
                db.LichSuDonHang.Add(new LichSuDonHang { MaDonHang = order.MaDonHang, TrangThaiCu = "PENDING_PAYMENT", TrangThaiMoi = "PENDING_CONFIRMATION", NguoiThucHienLoai = "SYSTEM", GhiChu = "Verified payOS payment" });
            }
        }
        // A paid callback after cancellation requires compensation, never resurrection.
        if (mustRefund)
            db.HoanTien.Add(new HoanTien { MaGiaoDich = payment.MaGiaoDich, MaYeuCauHoan = Guid.NewGuid().ToString(), LyDo = "Payment received after cancellation/expiry; manual reconciliation required.", SoTienHoan = payment.SoTien, TrangThai = "PENDING" });
        await db.SaveChangesAsync(ct);
        // The gateway confirmed the money, so the voucher use is final. (When the payment is being refunded
        // because the order was already cancelled, the slot was released at cancellation and stays released.)
        if (!mustRefund)
            await vouchers.CommitGroup(payment.MaNhomDonHang, ct);
        await tx.CommitAsync(ct);
        var payableIds = newlyPayable.Select(x => x.MaDonHang).ToArray();
        var notificationRows = payableIds.Length == 0 ? [] : await (from order in db.DonHang.AsNoTracking()
            join store in db.CuaHang on order.MaCuaHang equals store.MaCuaHang
            where payableIds.Contains(order.MaDonHang)
            select new { order.MaDonHang, store.MaNguoiBan, Quantity = db.ChiTietDonHang.Where(d => d.MaDonHang == order.MaDonHang).Sum(d => d.SoLuong) })
            .ToDictionaryAsync(x => x.MaDonHang, ct);
        foreach (var order in newlyPayable)
        {
            var info = notificationRows[order.MaDonHang];
            notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.DonHangMoi, new
            {
                maDonHang = order.MaDonHang,
                tenNguoiNhan = order.TenNguoiNhan,
                soMatHang = info.Quantity,
                tongTien = order.TongTien,
            });
        }
    }
}
