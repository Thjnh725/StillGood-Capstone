using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ReviewService
{
    private IQueryable<DanhGiaSanPham> ProductReviews(int productId) =>
        from review in db.DanhGiaSanPham
        join line in db.ChiTietDonHang on review.MaChiTietDonHang equals line.MaChiTietDonHang
        join lot in db.LoSanPham on line.MaLo equals lot.MaLo
        where lot.MaSanPham == productId
        select review;

    public async Task Report(RequestActor actor, int id, ReviewReportRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được báo cáo đánh giá.", 403);
        Guard.Require(!string.IsNullOrWhiteSpace(r.LyDo), "Cần nêu lý do báo cáo.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        Guard.Require(await db.DanhGiaSanPham.AnyAsync(x => x.MaDanhGia == id && x.TrangThai == "VISIBLE", ct), "Không tìm thấy đánh giá.", 404);
        Guard.Require(!await db.BaoCaoDanhGia.AnyAsync(x => x.MaDanhGia == id && x.MaNguoiMua == actor.Id && x.TrangThai == "SUBMITTED", ct), "Báo cáo của bạn đang chờ xem xét.", 409);
        db.BaoCaoDanhGia.Add(new BaoCaoDanhGia { MaDanhGia = id, MaNguoiMua = actor.Id, LyDo = r.LyDo.Trim() });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<object> Reports(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Buyer" or "Admin", "Không có quyền xem báo cáo.", 403);
        return await (from report in db.BaoCaoDanhGia
            join review in db.DanhGiaSanPham on report.MaDanhGia equals review.MaDanhGia
            where actor.Role == "Admin" || report.MaNguoiMua == actor.Id
            orderby report.MaBaoCao descending
            select new { report, review = new { review.MaDanhGia, review.NoiDung, review.SoSao, review.TrangThai } }).Take(100).ToListAsync(ct);
    }

    public async Task Moderate(RequestActor actor, int id, ReviewModerationRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được kiểm duyệt đánh giá.", 403);
        Guard.Require(!string.IsNullOrWhiteSpace(r.KetQua), "Cần ghi nhận lý do quyết định.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var report = await db.BaoCaoDanhGia.SingleOrDefaultAsync(x => x.MaBaoCao == id, ct) ?? throw new ApiException(404, "Không tìm thấy báo cáo.");
        Guard.Require(report.TrangThai == "SUBMITTED", "Báo cáo đã xử lý.", 409);
        var review = await db.DanhGiaSanPham.SingleAsync(x => x.MaDanhGia == report.MaDanhGia, ct);
        Guard.Require(review.TrangThai == "VISIBLE", "Đánh giá đã được gỡ; hãy tải lại danh sách.", 409);
        var affected = r.GoDanhGia ? await db.BaoCaoDanhGia.Where(x => x.MaDanhGia == review.MaDanhGia && x.TrangThai == "SUBMITTED").ToListAsync(ct) : [report];
        foreach (var item in affected) {
            item.TrangThai = r.GoDanhGia ? "REMOVED" : "KEPT";
            item.KetQua = r.KetQua.Trim(); item.MaNhanVien = actor.Id; item.NgayXuLy = DateTime.UtcNow;
        }
        if (r.GoDanhGia) { review.TrangThai = "REMOVED"; review.UpdatedAt = DateTime.UtcNow; }
        await db.SaveChangesAsync(ct);
        var productId = await (from line in db.ChiTietDonHang join lot in db.LoSanPham on line.MaLo equals lot.MaLo where line.MaChiTietDonHang == review.MaChiTietDonHang select lot.MaSanPham).SingleAsync(ct);
        var product = await db.SanPham.SingleAsync(x => x.MaSanPham == productId, ct);
        var query = ProductReviews(productId).Where(x => x.TrangThai == "VISIBLE");
        product.SoLuotDanhGia = await query.CountAsync(ct);
        product.DiemDanhGiaTrungBinh = decimal.Round(await query.AverageAsync(x => (decimal?)x.SoSao, ct) ?? 0, 2);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
