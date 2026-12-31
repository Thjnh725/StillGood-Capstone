using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class SellerQueries
{
    private static readonly Dictionary<string, string[]> OrderStatuses = new() {
        ["pending"] = ["PENDING_PAYMENT", "PENDING_CONFIRMATION"],
        ["active"] = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "READY_FOR_DELIVERY", "SHIPPING"],
        ["done"] = ["COMPLETED"], ["cancelled"] = ["CANCELLED"], ["returned"] = ["RETURN_PENDING", "RETURNED"]
    };

    public async Task<object> Orders(RequestActor actor, int storeId, string status, string receive, string? search, int page, int pageSize, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Seller", "Chỉ người bán được xem danh sách này.", 403);
        Guard.Require(page >= 1 && pageSize is >= 1 and <= 100, "Phân trang không hợp lệ.");
        Guard.Require(status == "all" || OrderStatuses.ContainsKey(status), "Trạng thái lọc không hợp lệ.");
        Guard.Require(receive is "ALL" or "STORE_PICKUP" or "DELIVERY", "Hình thức nhận hàng không hợp lệ.");
        var term = search?.Trim() ?? "";
        Guard.Require(term.Length <= 100, "Từ khóa tối đa 100 ký tự.");
        var store = await db.CuaHang.AsNoTracking().Where(s => s.MaCuaHang == storeId && s.MaNguoiBan == actor.Id)
            .Select(s => new { s.TenCuaHang }).SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Không tìm thấy cửa hàng của bạn.");
        var query = db.DonHang.AsNoTracking().Where(o => o.MaCuaHang == storeId);
        if (receive != "ALL") query = query.Where(o => o.LoaiNhanHang == receive);
        if (int.TryParse(term.TrimStart('#'), out var orderId)) query = query.Where(o => o.MaDonHang == orderId);
        else if (term.Length > 0) query = query.Where(o => o.TenNguoiNhan.Contains(term)
            || db.ChiTietDonHang.Any(c => c.MaDonHang == o.MaDonHang && c.TenSanPhamSnapshot.Contains(term)));
        // Counts include the full filtered store, before applying the active tab or page.
        var byStatus = await query.GroupBy(o => o.TrangThaiDonHang)
            .Select(g => new { Status = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Status, x => x.Count, ct);
        var counts = OrderStatuses.ToDictionary(x => x.Key, x => x.Value.Sum(s => byStatus.GetValueOrDefault(s)));
        counts["all"] = byStatus.Values.Sum();
        var total = counts[status];
        if (status != "all") {
            var selected = OrderStatuses[status];
            query = query.Where(o => selected.Contains(o.TrangThaiDonHang));
        }
        page = Math.Min(page, Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)));
        var items = await (from o in query.OrderByDescending(o => o.MaDonHang).Skip((page - 1) * pageSize).Take(pageSize)
            let preview = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang)
                .Select(c => new { c.HinhAnhSnapshot, c.TenSanPhamSnapshot }).FirstOrDefault()
            select new {
                o.MaDonHang, o.TenNguoiNhan, o.LoaiNhanHang, o.NgayDatHang, o.TrangThaiDonHang, o.TongTien,
                storeName = store.TenCuaHang,
                previewImage = preview != null ? preview.HinhAnhSnapshot : null,
                previewName = preview != null ? preview.TenSanPhamSnapshot : null,
                itemCount = db.ChiTietDonHang.Count(c => c.MaDonHang == o.MaDonHang)
            }).ToListAsync(ct);
        return new { page, pageSize, total, counts, items };
    }
}
