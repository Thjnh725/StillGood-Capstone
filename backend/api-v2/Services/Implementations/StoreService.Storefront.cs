using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.DTOs.Stores;

namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class StoreService
{
    private IQueryable<CuaHang> PublicStores => db.CuaHang.AsNoTracking().Where(s =>
        s.TrangThaiHoatDong == "ACTIVE" && s.TrangThaiXetDuyet == "APPROVED" &&
        db.NguoiBan.Any(b => b.MaNguoiBan == s.MaNguoiBan &&
            b.TrangThaiTaiKhoan == "ACTIVE" && b.TrangThaiXetDuyet == "APPROVED"));

    // A store locked for complaints stays visible (search and its page) so buyers can see why it is closed; only a store that
    // is active can sell, so SellableStoreProducts keeps using PublicStores.
    private IQueryable<CuaHang> VisibleStores => db.CuaHang.AsNoTracking().Where(s =>
        s.TrangThaiXetDuyet == "APPROVED" && (s.TrangThaiHoatDong == "ACTIVE" || (s.TrangThaiHoatDong == "INACTIVE" && s.MucViPham >= 3)) &&
        db.NguoiBan.Any(b => b.MaNguoiBan == s.MaNguoiBan && b.TrangThaiTaiKhoan == "ACTIVE" && b.TrangThaiXetDuyet == "APPROVED"));

    private IQueryable<SanPham> SellableStoreProducts(DateTime now) => db.SanPham.AsNoTracking().Where(p =>
        p.TrangThai == "ACTIVE" && PublicStores.Any(s => s.MaCuaHang == p.MaCuaHang) &&
        db.DanhMuc.Any(c => c.MaDanhMuc == p.MaDanhMuc && c.TrangThai) &&
        db.LoSanPham.Any(l => l.MaSanPham == p.MaSanPham && l.TrangThai == "ACTIVE" &&
            l.HanSuDung > now && l.NgayNhap <= now && l.SoLuongTon > 0 &&
            (!l.LaGiaiCuuTrongNgay || l.ThoiGianGiaiCuuKetThuc > now)));

    private async Task<List<StorefrontResponse>> PublicStoreProfiles(int? id, CancellationToken ct)
    {
        var query = VisibleStores;
        if (id.HasValue) query = query.Where(s => s.MaCuaHang == id.Value);
        var shops = await query.OrderBy(s => s.MaCuaHang).Select(s => new {
            s.MaCuaHang, s.TenCuaHang, s.MoTa, s.HinhAnh, s.DiaChi, s.ViDo, s.KinhDo, s.NgayDangKy, s.Hotline, s.GioLamViec, s.TrangThaiHoatDong, s.KhoaDen
        }).ToListAsync(ct);
        var products = SellableStoreProducts(DateTime.UtcNow);
        if (id.HasValue) products = products.Where(p => p.MaCuaHang == id.Value);
        var counts = await (from p in products
            join c in db.DanhMuc on p.MaDanhMuc equals c.MaDanhMuc
            group p by new { p.MaCuaHang, c.MaDanhMuc, c.TenDanhMuc } into g
            select new { g.Key.MaCuaHang, g.Key.MaDanhMuc, g.Key.TenDanhMuc, Count = g.Count() }).ToListAsync(ct);
        var categories = counts.ToLookup(c => c.MaCuaHang);
        return shops.Select(s => new StorefrontResponse(s.MaCuaHang, s.TenCuaHang, s.MoTa,
            s.HinhAnh, s.DiaChi, s.ViDo, s.KinhDo, s.NgayDangKy,
            categories[s.MaCuaHang].Sum(c => c.Count), categories[s.MaCuaHang]
                .OrderBy(c => c.TenDanhMuc).Select(c => new StoreCategoryResponse(c.MaDanhMuc, c.TenDanhMuc, c.Count)).ToList(),
            s.Hotline, s.GioLamViec, s.TrangThaiHoatDong != "ACTIVE", s.TrangThaiHoatDong != "ACTIVE" ? s.KhoaDen : null)).ToList();
    }

    public async Task<object> PublicDetail(int id, CancellationToken ct)
        => (await PublicStoreProfiles(id, ct)).SingleOrDefault()
            ?? throw new ApiException(404, "Không tìm thấy cửa hàng đang hoạt động.");

    public async Task<object> PublicProducts(int id, string? search, int? categoryId, int page, int pageSize, CancellationToken ct)
    {
        if (!await VisibleStores.AnyAsync(s => s.MaCuaHang == id, ct))
            throw new ApiException(404, "Không tìm thấy cửa hàng đang hoạt động.");
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var now = DateTime.UtcNow;
        var products = SellableStoreProducts(now).Where(p => p.MaCuaHang == id);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var tokens = search.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            foreach (var token in tokens)
            {
                var term = token.Normalize(System.Text.NormalizationForm.FormC).Replace("đ", "d").Replace("Đ", "D");
                products = products.Where(p =>
                    EF.Functions.Collate(p.TenSanPham.Replace("đ", "d").Replace("Đ", "D"), "Latin1_General_100_CI_AI").Contains(term)
                    || (p.ThuongHieu != null && EF.Functions.Collate(p.ThuongHieu.Replace("đ", "d").Replace("Đ", "D"), "Latin1_General_100_CI_AI").Contains(term)));
            }
        }
        if (categoryId.HasValue) products = products.Where(p => p.MaDanhMuc == categoryId.Value);
        var total = await products.CountAsync(ct);
        var items = await db.WithSoldCount(await products.OrderByDescending(p => p.MaSanPham).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct), ct);
        await db.WithCategoryNames(items, ct);
        await db.WithLotPricing(items, now, ct);
        return new { page, pageSize, total, items };
    }
}
