using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.DTOs.Complaints;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

// Two things that happen after a request has been agreed: the seller turns out to have no replacement to give, and goods that come
// back have to be inspected before they can be sold again.
public sealed partial class ComplaintService
{
    private static string UnavailableLabel(string? code) => code switch
    {
        "OUT_OF_STOCK" => "hết hàng",
        "NO_SUITABLE_LOT" => "không còn lô phù hợp (hạn sử dụng)",
        _ => "không thể cung cấp hàng thay thế",
    };

    // The seller agreed to replace the goods but has nothing to replace them with. Nothing is marked as exchanged: the buyer is
    // told and decides whether to take a refund into the StillGood wallet instead.
    public async Task ReplacementUnavailable(RequestActor actor, int id, ComplaintReplacementUnavailableRequest r, CancellationToken ct)
    {
        var note = r.GhiChu?.Trim() ?? "";
        Guard.Require(r.LyDo != "OTHER" || note.Length >= 10, "Nêu rõ lý do không thể đổi hàng (ít nhất 10 ký tự).");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await OwnedBySeller(actor, id, ct);
        Guard.Require(c.Tang == FeedbackRules.Tier1, "Hồ sơ đã chuyển cho quản trị viên; quản trị viên sẽ quyết định cách giải quyết.", 403);
        Guard.Require(c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE", "Chỉ báo không thể đổi hàng khi yêu cầu đang giải quyết bằng phương án đổi sản phẩm.", 409);
        Guard.Require(c.DoiHangGiaoLuc == null, "Bạn đã ghi nhận giao hàng đổi cho yêu cầu này.", 409);
        Guard.Require(c.DoiHangKhongCoLuc == null, "Bạn đã báo không thể đổi hàng. Đang chờ người mua chọn hoàn tiền.", 409);
        var now = DateTime.UtcNow;
        c.DoiHangKhongCoLuc = now;
        c.DoiHangKhongCoLyDo = r.LyDo;
        c.DoiHangKhongCoGhiChu = note.Length > 500 ? note[..500] : note;
        Log(id, c.TrangThai, c.TrangThai, "SELLER", actor.Id, $"Người bán không thể giao hàng đổi: {UnavailableLabel(r.LyDo)}." + (note.Length > 0 ? " " + note : ""));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiHetHangDoi,
            new { maKhieuNai = id, lyDo = UnavailableLabel(r.LyDo), ghiChu = note });
    }

    // The buyer takes the refund instead of the replacement. The request stays a tier-1 request: it is settled between the two
    // sides, so there is still no fee or violation point, and the refund is credited to the wallet by staff like any other.
    public async Task ReplacementToRefund(RequestActor actor, int id, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được chọn hoàn tiền thay cho đổi hàng.", 403);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(c.Tang == FeedbackRules.Tier1 && c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE" && c.DoiHangKhongCoLuc != null,
            "Yêu cầu này hiện không chờ bạn chọn hoàn tiền.", 409);
        Guard.Require(c.DoiHangGiaoLuc == null && c.ChuyenHoanTienLuc == null, "Yêu cầu này đã được xử lý.", 409);
        var now = DateTime.UtcNow;
        c.PhuongAnXuLy = "FULL_REFUND";
        c.HanGiaoHangDoi = null;
        c.ChuyenHoanTienLuc = now;
        Log(id, c.TrangThai, c.TrangThai, "BUYER", actor.Id, "Người mua đồng ý chuyển từ đổi hàng sang hoàn tiền vào Ví StillGood.");
        var created = await EnsureRefund(c, "Hoàn tiền thay cho đổi hàng, yêu cầu #" + id + " (cửa hàng không có hàng thay thế)", ct);
        if (!created)
            Log(id, "RESOLVING", "RESOLVING", "SYSTEM", null, "Chưa tạo được yêu cầu hoàn tiền tự động (chưa có giao dịch đã thanh toán phù hợp). Quản trị viên cần tạo yêu cầu hoàn tiền thủ công.");
        var seller = (await ContextOf(c.MaChiTietDonHang, ct)).MaNguoiBan;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        const string guide = "Sàn sẽ hoàn tiền vào Ví StillGood của người mua sau khi quản trị viên xác nhận.";
        notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.YeuCauNguoiBanDongY, new { maKhieuNai = id, phuongAn = ResolutionLabel("FULL_REFUND"), ghiChu = guide });
        notifications.SendNotification(NotificationRouting.Seller, seller, NotificationEvents.YeuCauNguoiBanDongY, new { maKhieuNai = id, phuongAn = ResolutionLabel("FULL_REFUND"), ghiChu = "Người mua chọn hoàn tiền thay cho đổi hàng. " + guide });
    }

    // The buyer does not want a refund either. The two sides have not agreed, so an admin looks at it.
    public async Task ReplacementUnavailableDispute(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được yêu cầu quản trị viên xem xét.", 403);
        var note = r.NoiDung?.Trim() ?? "";
        Guard.Require(note.Length >= 10, "Nêu rõ vì sao bạn không đồng ý hoàn tiền (ít nhất 10 ký tự).");
        var images = FeedbackRules.Images(r.HinhAnh);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(c.Tang == FeedbackRules.Tier1 && c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE" && c.DoiHangKhongCoLuc != null,
            "Yêu cầu này hiện không chờ bạn chọn hoàn tiền.", 409);
        Guard.Require(c.DoiHangGiaoLuc == null && c.ChuyenHoanTienLuc == null, "Yêu cầu này đã được xử lý.", 409);
        await AddBuyerImages(id, images, ct);
        var now = DateTime.UtcNow;
        Log(id, c.TrangThai, "IN_REVIEW", "BUYER", actor.Id, "Người mua không đồng ý hoàn tiền thay cho đổi hàng, nhờ quản trị viên xem xét. " + note);
        Escalate(c, "REPLACEMENT_UNAVAILABLE", now);
        var seller = (await ContextOf(c.MaChiTietDonHang, ct)).MaNguoiBan;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        const string why = "Cửa hàng không có hàng thay thế và người mua không đồng ý hoàn tiền.";
        notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = why });
        notifications.SendNotification(NotificationRouting.Seller, seller, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = why });
    }

    // Goods that come back wait for inspection. Called inside the transaction that settles the request; it only sets a flag and
    // never touches stock.
    internal static void ExpectReturnedGoods(KhieuNai c)
    {
        if (c.HangTraTrangThai != null || c.PhuongAnXuLy != "REPLACE")
            return;
        c.HangTraTrangThai = "AWAITING_INSPECTION";
    }

    // The store (or staff) decides whether returned goods can be sold again. Only RESELLABLE adds to stock, once, and only to the
    // lot the goods came from: the expiry date stays the lot's own, a new one is never invented.
    public async Task InspectReturnedGoods(RequestActor actor, int id, ComplaintReturnedGoodsRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Seller" or "Staff" or "Admin", "Không có quyền kiểm tra hàng trả về.", 403);
        var note = r.GhiChu?.Trim() ?? "";
        Guard.Require(r.KetQua != "NOT_RESELLABLE" || note.Length >= 5, "Ghi rõ tình trạng hàng (hỏng, mất niêm phong, hết hạn…) khi không đủ điều kiện bán lại.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = actor.Role == "Seller" ? await OwnedBySeller(actor, id, ct) : await db.KhieuNai.FindAsync([id], ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(c.PhuongAnXuLy == "REPLACE", "Hoàn tiền không yêu cầu trả sản phẩm; không thể ghi nhận hàng trả về cho hồ sơ này.", 409);
        Guard.Require(c.HangTraTrangThai == "AWAITING_INSPECTION" && !c.HangTraDaCongKho, "Hàng trả về của hồ sơ này không chờ kiểm tra hoặc đã được kiểm tra.", 409);
        var line = await db.ChiTietDonHang.SingleAsync(x => x.MaChiTietDonHang == c.MaChiTietDonHang, ct);
        var returned = r.SoLuong ?? line.SoLuong;
        Guard.Require(returned >= 1 && returned <= line.SoLuong, $"Số lượng hàng trả về phải từ 1 đến {line.SoLuong}.");
        var now = DateTime.UtcNow;
        var added = 0;
        if (r.KetQua == "RESELLABLE")
        {
            var lot = await db.LoSanPham.SingleAsync(x => x.MaLo == line.MaLo, ct);
            Guard.Require(lot.HanSuDung > now, "Lô hàng đã hết hạn nên không thể bán lại.", 409);
            // A lot can never hold more than was received into it; that cap is what makes a repeated call harmless as well.
            added = Math.Min(returned, lot.SoLuongNhap - lot.SoLuongTon - lot.SoLuongDaGiu);
            Guard.Require(added > 0, "Lô hàng không còn chỗ để nhận thêm hàng trả về.", 409);
            lot.SoLuongTon += added;
            if (lot.TrangThai == "SOLD_OUT")
                lot.TrangThai = "ACTIVE";
            c.HangTraDaCongKho = true;
        }
        c.HangTraTrangThai = r.KetQua;
        c.HangTraSoLuong = r.KetQua == "RESELLABLE" ? added : returned;
        c.HangTraKiemTraLuc = now;
        c.HangTraKiemTraBoiLoai = actor.Role == "Seller" ? "SELLER" : "STAFF";
        c.HangTraKiemTraBoiId = actor.Id;
        c.HangTraGhiChu = note.Length > 500 ? note[..500] : note;
        Log(id, c.TrangThai, c.TrangThai, actor.Role == "Seller" ? "SELLER" : "STAFF", actor.Id,
            r.KetQua == "RESELLABLE" ? $"Hàng trả về đủ điều kiện bán lại, đã cộng {added} sản phẩm vào tồn kho của lô (hạn sử dụng giữ nguyên). {note}"
                                     : $"Hàng trả về không đủ điều kiện bán lại, không cộng vào tồn kho. {note}");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
