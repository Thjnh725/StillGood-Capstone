using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;
public sealed partial class ComplaintService
{
    public async Task Evidence(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ chủ khiếu nại được bổ sung bằng chứng.", 403);
        Guard.Require(!string.IsNullOrWhiteSpace(r.NoiDung), "Nhập nội dung bổ sung.");
        var images = FeedbackRules.RequiredEvidence(r.HinhAnh);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var complaint = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(complaint.TrangThai == "NEEDS_EVIDENCE", "Khiếu nại hiện không chờ bổ sung bằng chứng.", 409);
        Guard.Require(complaint.HanBoSungBangChung == null || DateTime.UtcNow <= complaint.HanBoSungBangChung, "Đã quá hạn bổ sung bằng chứng cho khiếu nại này.", 409);
        // The 10-file cap covers the buyer's own files; a URL can appear only once per complaint whoever added it.
        var existing = await db.HinhAnhKhieuNai.Where(x => x.MaKhieuNai == id).Select(x => new { x.Url, x.NguoiTaiLen }).ToListAsync(ct);
        var buyerUrls = existing.Where(x => x.NguoiTaiLen == "BUYER").Select(x => x.Url);
        Guard.Require(buyerUrls.Union(images).Count() <= 10, "Mỗi khiếu nại được lưu tối đa 10 ảnh, gồm ảnh bổ sung.");
        foreach (var image in images.Where(url => existing.All(x => x.Url != url))) db.HinhAnhKhieuNai.Add(new HinhAnhKhieuNai { MaKhieuNai = id, Url = image, NguoiTaiLen = "BUYER" });
        db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = id, TrangThaiCu = complaint.TrangThai, TrangThaiMoi = "IN_REVIEW", NguoiThucHienLoai = "BUYER", NguoiThucHienId = actor.Id, GhiChu = r.NoiDung.Trim() });
        complaint.TrangThai = "IN_REVIEW";
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Buyer, actor.Id, NotificationEvents.KhieuNaiDangXemXet, new { maKhieuNai = id });
    }
}
