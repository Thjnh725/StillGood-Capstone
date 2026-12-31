using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class SellerQueries(V2DbContext db) : ISellerQueries
{
    public async Task<object> Search(RequestActor actor, int storeId, string? q, CancellationToken ct)
    {
        if (!await db.CuaHang.AnyAsync(s => s.MaCuaHang == storeId && s.MaNguoiBan == actor.Id, ct))
            throw new ApiException(404, "Không tìm thấy cửa hàng của bạn.");
        var query = (q ?? "").Trim();
        if (query.Length < 2) return new { items = Array.Empty<object>() };
        Guard.Require(query.Length <= 100, "Từ khóa tối đa 100 ký tự.");
        _ = int.TryParse(query.TrimStart('#'), out var id);
        var orders = await db.DonHang.AsNoTracking().Where(o => o.MaCuaHang == storeId &&
            (o.MaDonHang == id || o.TenNguoiNhan.Contains(query) || o.SDTNguoiNhan.Contains(query)))
            .OrderByDescending(o => o.MaDonHang).Take(5)
            .Select(o => new { kind = "order", id = o.MaDonHang, title = "Đơn #" + o.MaDonHang, subtitle = o.TenNguoiNhan + " · " + o.TrangThaiDonHang }).ToListAsync(ct);
        var products = await db.SanPham.AsNoTracking().Where(p => p.MaCuaHang == storeId &&
            (p.MaSanPham == id || p.TenSanPham.Contains(query))).OrderBy(p => p.TenSanPham).Take(5)
            .Select(p => new { kind = "product", id = p.MaSanPham, title = p.TenSanPham, subtitle = "Sản phẩm #" + p.MaSanPham, product = p,
                anhPhu = db.HinhAnhSanPham.Where(i => i.MaSanPham == p.MaSanPham).OrderBy(i => i.ThuTu).Select(i => i.Url).ToArray() }).ToListAsync(ct);
        var lots = await (from l in db.LoSanPham.AsNoTracking() join p in db.SanPham.AsNoTracking() on l.MaSanPham equals p.MaSanPham
                          where p.MaCuaHang == storeId && (l.MaLo == id || l.MaLoCuaNguoiBan.Contains(query))
                          orderby l.MaLo descending
                          select new { kind = "lot", id = l.MaLo, title = l.MaLoCuaNguoiBan, subtitle = p.TenSanPham,
                              product = new { p.MaSanPham, p.MaCuaHang, p.TenSanPham, p.GiaGoc } }).Take(5).ToListAsync(ct);
        return new { items = orders.Cast<object>().Concat(products).Concat(lots).ToArray() };
    }
    public async Task<object> RecentOrders(RequestActor actor, int storeId, int page, CancellationToken ct)
    {
        if (!await db.CuaHang.AnyAsync(s => s.MaCuaHang == storeId && s.MaNguoiBan == actor.Id, ct))
            throw new ApiException(404, "Không tìm thấy cửa hàng của bạn.");
        const int pageSize = 5;
        var query = db.DonHang.AsNoTracking().Where(o => o.MaCuaHang == storeId);
        var total = await query.CountAsync(ct);
        page = Math.Clamp(page, 1, Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)));
        var items = await (from o in query.OrderByDescending(o => o.MaDonHang).Skip((page - 1) * pageSize).Take(pageSize)
                           let preview = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang).Select(c => new { c.HinhAnhSnapshot, c.TenSanPhamSnapshot }).FirstOrDefault()
                           select new
                           {
                               o.MaDonHang,
                               o.TenNguoiNhan,
                               o.LoaiNhanHang,
                               o.NgayDatHang,
                               o.TrangThaiDonHang,
                               previewImage = preview != null ? preview.HinhAnhSnapshot : null,
                               previewName = preview != null ? preview.TenSanPhamSnapshot : null
                           }).ToListAsync(ct);
        return new { page, pageSize, total, items };
    }
}
