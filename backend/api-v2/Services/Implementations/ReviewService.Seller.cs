using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ReviewService
{
    private sealed class ProductReviewSummary
    {
        public int MaSanPham { get; set; }
        public string TenSanPham { get; set; } = "";
        public string? MaSKU { get; set; }
        public string? HinhAnh { get; set; }
        public int Total { get; set; }
        public decimal Average { get; set; }
        public int Star5 { get; set; }
        public int Star4 { get; set; }
        public int Star3 { get; set; }
        public int Star2 { get; set; }
        public int Star1 { get; set; }
        public DateTime Latest { get; set; }
    }

    // Aggregate BEFORE pagination: every product occurs once, across all order lines/lots.
    private IQueryable<ProductReviewSummary> StoreReviewSummaries(int storeId) =>
        from review in db.DanhGiaSanPham.AsNoTracking()
        join line in db.ChiTietDonHang on review.MaChiTietDonHang equals line.MaChiTietDonHang
        join lot in db.LoSanPham on line.MaLo equals lot.MaLo
        join product in db.SanPham on lot.MaSanPham equals product.MaSanPham
        where product.MaCuaHang == storeId && review.TrangThai == "VISIBLE"
        group review by new { product.MaSanPham, product.TenSanPham, product.MaSKU, product.HinhAnh } into g
        select new ProductReviewSummary
        {
            MaSanPham = g.Key.MaSanPham, TenSanPham = g.Key.TenSanPham,
            MaSKU = g.Key.MaSKU, HinhAnh = g.Key.HinhAnh,
            Total = g.Count(), Average = g.Average(x => (decimal)x.SoSao),
            Star5 = g.Count(x => x.SoSao == 5), Star4 = g.Count(x => x.SoSao == 4),
            Star3 = g.Count(x => x.SoSao == 3), Star2 = g.Count(x => x.SoSao == 2),
            Star1 = g.Count(x => x.SoSao == 1), Latest = g.Max(x => x.ThoiGian)
        };

    public async Task<object> StoreProducts(RequestActor actor, int storeId, string? search, string sort, int page, int pageSize, CancellationToken ct)
    {
        await ownership.OwnedStore(storeId, actor.Id, ct);
        Guard.Require(page >= 1 && pageSize is >= 1 and <= 100, "Phân trang không hợp lệ.");
        Guard.Require(new[] { "most", "least", "highest", "lowest", "latest" }.Contains(sort), "Sắp xếp không hợp lệ.");
        var query = StoreReviewSummaries(storeId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x => x.TenSanPham.Contains(term) || (x.MaSKU != null && x.MaSKU.Contains(term)));
        }
        var total = await query.CountAsync(ct);
        var ordered = sort switch
        {
            "least" => query.OrderBy(x => x.Total),
            "highest" => query.OrderByDescending(x => x.Average),
            "lowest" => query.OrderBy(x => x.Average),
            "latest" => query.OrderByDescending(x => x.Latest),
            _ => query.OrderByDescending(x => x.Total)
        };
        var items = await ordered.ThenBy(x => x.MaSanPham).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new { page, pageSize, total, items };
    }

    public async Task<object> StoreProductReviews(RequestActor actor, int storeId, int productId, byte? stars, bool hasMedia, string sort, int page, int pageSize, CancellationToken ct)
    {
        await ownership.OwnedStore(storeId, actor.Id, ct);
        Guard.Require(page >= 1 && pageSize is >= 1 and <= 100, "Phân trang không hợp lệ.");
        Guard.Require(!stars.HasValue || stars.Value is >= 1 and <= 5, "Số sao không hợp lệ.");
        Guard.Require(sort is "newest" or "oldest" or "highest" or "lowest", "Sắp xếp không hợp lệ.");
        Guard.Require(await db.SanPham.AnyAsync(x => x.MaSanPham == productId && x.MaCuaHang == storeId, ct), "Không tìm thấy sản phẩm.", 404);
        var summary = await StoreReviewSummaries(storeId).SingleOrDefaultAsync(x => x.MaSanPham == productId, ct);
        var query = ProductReviews(productId).AsNoTracking().Where(x => x.TrangThai == "VISIBLE");
        if (stars.HasValue) query = query.Where(x => x.SoSao == stars.Value);
        if (hasMedia) query = query.Where(x => db.HinhAnhDanhGia.Any(m => m.MaDanhGia == x.MaDanhGia));
        var total = await query.CountAsync(ct);
        var ordered = sort switch
        {
            "oldest" => query.OrderBy(x => x.ThoiGian),
            "highest" => query.OrderByDescending(x => x.SoSao).ThenByDescending(x => x.ThoiGian),
            "lowest" => query.OrderBy(x => x.SoSao).ThenByDescending(x => x.ThoiGian),
            _ => query.OrderByDescending(x => x.ThoiGian)
        };
        var rows = await ordered.ThenByDescending(x => x.MaDanhGia).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new {
                x.MaDanhGia, x.SoSao, x.TieuDe, x.NoiDung, x.ThoiGian, x.TagPhanLoai,
                TenKhachHang = db.NguoiMua.Where(b => b.MaNguoiMua == x.MaNguoiMua).Select(b => b.HoVaTen).FirstOrDefault()
            }).ToListAsync(ct);
        var ids = rows.Select(x => x.MaDanhGia).ToArray();
        var media = await db.HinhAnhDanhGia.AsNoTracking().Where(x => ids.Contains(x.MaDanhGia)).OrderBy(x => x.ThuTu).ToListAsync(ct);
        var byReview = media.ToLookup(x => x.MaDanhGia);
        return new { page, pageSize, total, summary, items = rows.Select(x => new {
            x.MaDanhGia, x.SoSao, x.TieuDe, x.NoiDung, x.ThoiGian, x.TenKhachHang,
            Tags = string.IsNullOrEmpty(x.TagPhanLoai) ? [] : x.TagPhanLoai.Split(','),
            Media = byReview[x.MaDanhGia].Select(m => new { m.Url, m.LoaiMedia })
        }) };
    }
}
