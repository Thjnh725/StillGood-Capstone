using System.Reflection;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Notifications;

internal static class NotificationEventTests
{
    public static async Task Run()
    {
        using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer("Server=localhost;Database=NotConnected;Integrated Security=true;TrustServerCertificate=true").Options);
        var queue = new NotificationQueue();
        var notifications = new NotificationService(db, queue);
        var data = new { maDonHang = 34, maKhieuNai = 12, maHoanTien = 56, maKhuyenMai = 78, ma = "SALE10", soTien = 50000m,
            tenSanPham = "Sản phẩm", tenNguoiNhan = "Khách", soMatHang = 2, tongTien = 100000m,
            hieuLucTu = "2026-11-10T00:00:00Z", hieuLucDen = "2026-11-12T00:00:00Z", trangThai = "PROCESSING" };
        foreach (var role in new[] { NotificationRouting.Buyer, NotificationRouting.Seller })
        foreach (var type in new[] { NotificationEvents.DonHangMoi, NotificationEvents.KhieuNaiMoi, NotificationEvents.YeuCauDoiHoanMoi,
            NotificationEvents.KhuyenMaiMoi, NotificationEvents.KhieuNaiDaTiepNhan, NotificationEvents.KhieuNaiDangXemXet,
            NotificationEvents.DonSanSangGiao, NotificationEvents.HoanTienCapNhat, NotificationEvents.KhieuNaiDaHoanTien })
        {
            notifications.SendNotification(role, 123, type, data);
            if (!queue.Reader.TryRead(out var job) || job.VaiTro != role || job.MaNguoiNhan != 123 || job.Loai != type
                || string.IsNullOrWhiteSpace(job.TieuDe) || string.IsNullOrWhiteSpace(job.NoiDung)
                || JsonNode.Parse(job.DuLieu)?["maDonHang"]?.GetValue<int>() != 34)
                throw new Exception("Notification routing or payload failed: " + type);
        }
        foreach (var (status, label) in new[] { ("PENDING", "chờ xử lý"), ("PROCESSING", "đang chuyển tiền"),
            ("SUCCEEDED", "thành công"), ("FAILED", "chưa thành công"), ("CANCELLED", "đã hủy") })
        {
            var payload = new JsonObject { ["maHoanTien"] = 56, ["soTien"] = 50000m, ["trangThai"] = status };
            var notice = NotificationEvents.Build(NotificationEvents.HoanTienCapNhat, payload);
            if (!notice.NoiDung.Contains(label) || notice.NoiDung.Contains(status)) throw new Exception("Refund status not localized");
        }
        var promotion = NotificationEvents.Build(NotificationEvents.KhuyenMaiMoi,
            System.Text.Json.JsonSerializer.SerializeToNode(data)!.AsObject());
        if (!promotion.NoiDung.Contains("10/11/2026 07:00") || !promotion.NoiDung.Contains("SALE10"))
            throw new Exception("Voucher dates must use Vietnam time and include the code");
        // These paths must never query recipients or emit notifications for drafts or expired codes.
        var service = new VoucherService(db, notifications);
        var publish = typeof(VoucherService).GetMethod("NotifyPublished", BindingFlags.NonPublic | BindingFlags.Instance)!;
        foreach (var voucher in new[] { new KhuyenMai { TrangThai = "INACTIVE", HieuLucDen = DateTime.UtcNow.AddDays(2) },
            new KhuyenMai { TrangThai = "ACTIVE", HieuLucDen = DateTime.UtcNow.AddDays(-1) } })
            await (Task)publish.Invoke(service, [voucher, CancellationToken.None])!;
        if (queue.Reader.TryRead(out _)) throw new Exception("Unpublished vouchers must not notify buyers");
        var orders = new OrderService(db, null!, null!, null!, notifications, null!, null!, null!, null!, null!);
        var statusChanged = typeof(OrderService).GetMethod("NotifyStatusChange", BindingFlags.NonPublic | BindingFlags.Instance)!;
        foreach (var (status, type) in new[] {
            ("CONFIRMED", NotificationEvents.DonDaXacNhan), ("PREPARING", NotificationEvents.DonDangChuanBi),
            ("READY_FOR_DELIVERY", NotificationEvents.DonSanSangGiao), ("SHIPPING", NotificationEvents.DonDangGiao),
            ("READY_FOR_PICKUP", NotificationEvents.DonSanSangNhan), ("COMPLETED", NotificationEvents.DonGiaoThanhCong),
            ("CANCELLED", NotificationEvents.DonBiHuy) })
        {
            await (Task)statusChanged.Invoke(orders, [new DonHang { MaDonHang = 34, MaNguoiMua = 123, LoaiNhanHang = "STORE_PICKUP" }, false, status, null, CancellationToken.None])!;
            if (!queue.Reader.TryRead(out var job) || job.VaiTro != NotificationRouting.Buyer || job.MaNguoiNhan != 123 || job.Loai != type)
                throw new Exception("Order status notification missing or sent to wrong buyer: " + status);
        }
        Console.WriteLine("PASS notification routing/payloads, Vietnamese refund statuses, voucher dates and publication guards (no live DB or messages)");
    }
}
