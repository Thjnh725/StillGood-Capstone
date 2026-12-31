using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ReviewService(V2DbContext db, IOwnershipService ownership) : IReviewService
{
    private IQueryable<DanhGiaSanPham> OrderProductReviews(int orderId, int productId) =>
        from review in db.DanhGiaSanPham
        join line in db.ChiTietDonHang on review.MaChiTietDonHang equals line.MaChiTietDonHang
        join lot in db.LoSanPham on line.MaLo equals lot.MaLo
        where line.MaDonHang == orderId && lot.MaSanPham == productId
        select review;

    public async Task<object> ForStore(RequestActor actor, int storeId, byte? stars, int page, int pageSize, CancellationToken ct)
    {
        await ownership.OwnedStore(storeId, actor.Id, ct);
        Guard.Require(page >= 1 && pageSize is >= 1 and <= 100, "Invalid pagination.");
        var q = from review in db.DanhGiaSanPham
                join line in db.ChiTietDonHang on review.MaChiTietDonHang equals line.MaChiTietDonHang
                join lot in db.LoSanPham on line.MaLo equals lot.MaLo
                join p in db.SanPham on lot.MaSanPham equals p.MaSanPham
                where p.MaCuaHang == storeId && review.TrangThai == "VISIBLE"
                select new { review, p.MaSanPham, p.TenSanPham };
        if (stars.HasValue) q = q.Where(x => x.review.SoSao == stars.Value);
        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(x => x.review.ThoiGian).ThenByDescending(x => x.review.MaDanhGia)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new
            {
                x.review.MaDanhGia,
                x.MaSanPham,
                x.TenSanPham,
                x.review.SoSao,
                x.review.TieuDe,
                x.review.NoiDung,
                x.review.ThoiGian,
                x.review.TagPhanLoai,
            }).AsNoTracking().ToListAsync(ct);
        var ids = rows.Select(x => x.MaDanhGia).ToArray();
        var media = await db.HinhAnhDanhGia.Where(i => ids.Contains(i.MaDanhGia)).OrderBy(i => i.ThuTu).AsNoTracking().ToListAsync(ct);
        var byReview = media.ToLookup(m => m.MaDanhGia);
        return new
        {
            page,
            pageSize,
            total,
            items = rows.Select(x => new
            {
                x.MaDanhGia,
                x.MaSanPham,
                x.TenSanPham,
                x.SoSao,
                x.TieuDe,
                x.NoiDung,
                x.ThoiGian,
                Tags = string.IsNullOrEmpty(x.TagPhanLoai) ? [] : x.TagPhanLoai.Split(','),
                Media = byReview[x.MaDanhGia].Select(m => new { m.Url, m.LoaiMedia }).ToList(),
            }),
        };
    }

    public async Task<object> Get(RequestActor actor, int productId, byte? stars, bool? hasMedia, CancellationToken ct)
    {
        var q = from review in db.DanhGiaSanPham
                join line in db.ChiTietDonHang on review.MaChiTietDonHang equals line.MaChiTietDonHang
                join lot in db.LoSanPham on line.MaLo equals lot.MaLo
                where lot.MaSanPham == productId && review.TrangThai == "VISIBLE"
                select review;
        if (stars.HasValue) q = q.Where(x => x.SoSao == stars.Value);
        if (hasMedia == true) q = q.Where(x => db.HinhAnhDanhGia.Any(i => i.MaDanhGia == x.MaDanhGia));
        var rows = await q.Select(review => new
        {
            review.MaDanhGia,
            review.SoSao,
            review.TieuDe,
            review.NoiDung,
            review.ThoiGian,
            review.TagPhanLoai
        }).AsNoTracking().OrderByDescending(x => x.ThoiGian).ThenByDescending(x => x.MaDanhGia).Take(100).ToListAsync(ct);
        var ids = rows.Select(x => x.MaDanhGia).ToArray();
        var media = await db.HinhAnhDanhGia.Where(i => ids.Contains(i.MaDanhGia)).OrderBy(i => i.ThuTu).AsNoTracking().ToListAsync(ct);
        var byReview = media.ToLookup(m => m.MaDanhGia);
        return rows.Select(x => new
        {
            x.MaDanhGia,
            x.SoSao,
            x.TieuDe,
            x.NoiDung,
            x.ThoiGian,
            Tags = string.IsNullOrEmpty(x.TagPhanLoai) ? [] : x.TagPhanLoai.Split(','),
            Media = byReview[x.MaDanhGia].Select(m => new { m.Url, m.LoaiMedia }).ToList()
        });
    }

    public async Task<DanhGiaSanPham> Create(RequestActor actor, ReviewRequest r, CancellationToken ct)
    {
        var buyer = actor.Id;
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được đánh giá.", 403);
        Guard.Require(r.SoSao is >= 1 and <= 5 && !string.IsNullOrWhiteSpace(r.NoiDung), "Nhập số sao và nội dung nhận xét.");
        var images = StillGood.Api.V2.Domain.FeedbackRules.Images(r.HinhAnh);
        var tags = StillGood.Api.V2.Domain.FeedbackRules.Tags(r.Tags);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var line = await (from detail in db.ChiTietDonHang
                          join order in db.DonHang on detail.MaDonHang equals order.MaDonHang
                          where detail.MaChiTietDonHang == r.MaChiTietDonHang && order.MaNguoiMua == buyer && order.TrangThaiDonHang == "COMPLETED"
                          select detail).SingleOrDefaultAsync(ct);
        Guard.Require(line != null, "Only completed purchased items can be reviewed.", 403);
        var productId = await db.LoSanPham.Where(x => x.MaLo == line!.MaLo).Select(x => x.MaSanPham).SingleAsync(ct);
        Guard.Require(!await OrderProductReviews(line!.MaDonHang, productId).AnyAsync(x => x.MaNguoiMua == buyer, ct), "Bạn đã đánh giá sản phẩm này trong đơn hàng này.", 409);
        var review = new DanhGiaSanPham { MaChiTietDonHang = r.MaChiTietDonHang, MaNguoiMua = buyer, SoSao = r.SoSao, TieuDe = r.TieuDe, NoiDung = r.NoiDung, TagPhanLoai = tags, TrangThai = "VISIBLE" };
        db.DanhGiaSanPham.Add(review);
        await db.SaveChangesAsync(ct);
        for (byte i = 0; i < images.Length; i++) db.HinhAnhDanhGia.Add(new HinhAnhDanhGia { MaDanhGia = review.MaDanhGia, Url = images[i], ThuTu = i, LoaiMedia = images[i].Contains("/video/upload/") ? "VIDEO" : "IMAGE" });
        var lot = await db.LoSanPham.SingleAsync(x => x.MaLo == line!.MaLo, ct);
        var p = await db.SanPham.SingleAsync(x => x.MaSanPham == lot.MaSanPham, ct);
        var q = from v in db.DanhGiaSanPham join d in db.ChiTietDonHang on v.MaChiTietDonHang equals d.MaChiTietDonHang join l in db.LoSanPham on d.MaLo equals l.MaLo where l.MaSanPham == p.MaSanPham && v.TrangThai == "VISIBLE" select v;
        p.SoLuotDanhGia = await q.CountAsync(ct);
        p.DiemDanhGiaTrungBinh = decimal.Round(await q.AverageAsync(x => (decimal)x.SoSao, ct), 2);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return review;
    }


}

