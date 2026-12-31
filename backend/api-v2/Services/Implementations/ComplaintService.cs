using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ComplaintService(V2DbContext db, IWalletService wallet, IViolationService violations, INotificationService notifications) : IComplaintService
{
    // A notification is queued only after its transaction commits, so a rollback never tells anyone about a change that did not happen.
    private sealed record Notice(string VaiTro, int MaNguoiNhan, string Loai, object Data);

    private sealed record Context(int MaDonHang, string TenSanPham, int MaNguoiBan);

    private void Send(List<Notice> notices)
    {
        foreach (var n in notices)
            notifications.SendNotification(n.VaiTro, n.MaNguoiNhan, n.Loai, n.Data);
    }

    private static string Vn(DateTime utc) => utc.AddHours(7).ToString("dd/MM/yyyy HH:mm") + " (giờ VN)";

    private Task<Context> ContextOf(int maChiTietDonHang, CancellationToken ct) =>
        (from line in db.ChiTietDonHang.AsNoTracking()
         join o in db.DonHang.AsNoTracking() on line.MaDonHang equals o.MaDonHang
         join s in db.CuaHang.AsNoTracking() on o.MaCuaHang equals s.MaCuaHang
         where line.MaChiTietDonHang == maChiTietDonHang
         select new Context(o.MaDonHang, line.TenSanPhamSnapshot, s.MaNguoiBan)).SingleAsync(ct);

    private void Log(int id, string? from, string to, string who, int? whoId, string? note) =>
        db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = id, TrangThaiCu = from, TrangThaiMoi = to, NguoiThucHienLoai = who, NguoiThucHienId = whoId, GhiChu = note });

    // Another active staff member exists who could take over a review, so the person who decided cannot review their own decision.
    private Task<bool> OtherApproverExists(int actorId, CancellationToken ct) =>
        db.NhanVien.AnyAsync(x => x.MaNhanVien != actorId && x.TrangThai == "ACTIVE", ct);

    private IQueryable<KhieuNai> Accessible(RequestActor actor) => actor.IsInRole("Buyer") ? db.KhieuNai.Where(x => x.MaNguoiMua == actor.Id) : actor.IsInRole("Seller")
        ? db.KhieuNai.Where(x => db.ChiTietDonHang.Any(d => d.MaChiTietDonHang == x.MaChiTietDonHang && db.DonHang.Any(o => o.MaDonHang == d.MaDonHang && db.CuaHang.Any(s => s.MaCuaHang == o.MaCuaHang && s.MaNguoiBan == actor.Id)))) : actor.Role is "Staff" or "Admin" ? db.KhieuNai : throw new ApiException(403, "Không có quyền xem khiếu nại.");

    // Admin/staff need to know which order and which store a complaint is about
    // without opening the order separately — surface both alongside the complaint.
    public async Task<object> Get(RequestActor actor, CancellationToken ct) =>
        await (from c in Accessible(actor)
               join line in db.ChiTietDonHang on c.MaChiTietDonHang equals line.MaChiTietDonHang
               join o in db.DonHang on line.MaDonHang equals o.MaDonHang
               join s in db.CuaHang on o.MaCuaHang equals s.MaCuaHang
               orderby c.MaKhieuNai descending
               select new
               {
                   c.MaKhieuNai, c.MaChiTietDonHang, c.MaNguoiMua, c.MaNhanVienPhuTrach,
                   c.LoaiKhieuNai, c.TieuDe, c.NoiDung, c.TrangThai, c.PhuongAnXuLy, c.LyDoTuChoi,
                   c.NgayTao, c.NgayTiepNhan, c.NgayHoanTat,
                   c.HanTiepNhan, c.HanBoSungBangChung, c.HanPhanHoiNguoiBan, c.HanKhangNghi, c.DaKhangNghi,
                   c.Tang, c.PhuongAnMongMuon, c.LenTangLuc, c.LenTangLyDo, c.LyDoDong, c.HanGiaoHangDoi,
                   c.NguoiBanQuanDiem, c.NguoiBanChapNhanLuc, c.KhangNghiBoi, c.NguoiMuaKhangNghi, c.HanXemXetLaiNguoiMua,
                   c.DoiHangGiaoLuc, c.DoiHangNhanLuc, c.DoiHangChuaNhanLuc, c.DoiHangQuaHanLuc, c.DoiHangXacMinhLuc,
                   maDonHang = o.MaDonHang,
                   tenCuaHang = s.TenCuaHang,
               }).AsNoTracking().ToListAsync(ct);

    public async Task<object> Get(RequestActor actor, int id, CancellationToken ct)
    {
        var complaint = await Accessible(actor).AsNoTracking().SingleOrDefaultAsync(x => x.MaKhieuNai == id, ct) ?? throw new ApiException(404, "Complaint not found.");
        var item = await (from line in db.ChiTietDonHang
                           join o in db.DonHang on line.MaDonHang equals o.MaDonHang
                           join s in db.CuaHang on o.MaCuaHang equals s.MaCuaHang
                           where line.MaChiTietDonHang == complaint.MaChiTietDonHang
                           select new { line.MaDonHang, line.TenSanPhamSnapshot, line.SoLuong, line.DonGia, s.MaCuaHang, s.TenCuaHang }).SingleAsync(ct);
        // Staff members are named so the seller and buyer can see who made each decision; buyers and sellers appear by role only.
        var history = await (from h in db.LichSuKhieuNai.AsNoTracking()
                             where h.MaKhieuNai == id
                             join st in db.NhanVien.AsNoTracking() on h.NguoiThucHienId equals (int?)st.MaNhanVien into staff
                             from s in staff.DefaultIfEmpty()
                             orderby h.ThoiGian, h.MaLichSu
                             select new
                             {
                                 h.MaLichSu, h.MaKhieuNai, h.TrangThaiCu, h.TrangThaiMoi, h.NguoiThucHienLoai, h.NguoiThucHienId, h.GhiChu, h.ThoiGian,
                                 nguoiThucHien = h.NguoiThucHienLoai == "STAFF" ? (s != null ? s.HoVaTen : null) : null,
                             }).ToListAsync(ct);
        return new
        {
            complaint,
            images = await db.HinhAnhKhieuNai.Where(x => x.MaKhieuNai == id).AsNoTracking().ToListAsync(ct),
            history,
            item,
            maGiaoDich = await (from o in db.DonHang join p in db.GiaoDichThanhToan on o.MaNhomDonHang equals p.MaNhomDonHang where o.MaDonHang == item.MaDonHang select (long?)p.MaGiaoDich).FirstOrDefaultAsync(ct)
        };
    }


    public async Task<KhieuNai> Create(RequestActor actor, ComplaintRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được gửi khiếu nại.", 403);
        Guard.Require(new[] { "DAMAGED", "WRONG_ITEM", "MISSING_ITEM", "EXPIRY_MISMATCH", "DELIVERY", "OTHER" }.Contains(r.LoaiKhieuNai), "Invalid complaint type.");
        // A report of a special problem skips the remedy rule and the countdown but is always decided by an admin.
        var exception = !string.IsNullOrWhiteSpace(r.LyDoNgoaiLe);
        if (exception)
            Guard.Require(ComplaintPolicy.ExceptionReasons.Contains(r.LyDoNgoaiLe!), "Lý do báo cáo đặc biệt không hợp lệ.");
        if (exception && r.PhuongAnMongMuon != null || !exception)
            Guard.Require(r.PhuongAnMongMuon is "REPLACE" or "FULL_REFUND", "Chọn cách bạn muốn được xử lý: đổi trả hoặc hoàn tiền.");
        var images = FeedbackRules.RequiredEvidence(r.HinhAnh);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var orderId = await (from line in db.ChiTietDonHang join order in db.DonHang on line.MaDonHang equals order.MaDonHang
                             where line.MaChiTietDonHang == r.MaChiTietDonHang && order.MaNguoiMua == actor.Id && order.TrangThaiDonHang == "COMPLETED"
                             select (int?)order.MaDonHang).FirstOrDefaultAsync(ct);
        Guard.Require(orderId != null, "Chỉ được khiếu nại sản phẩm trong đơn đã nhận và hoàn thành.", 403);
        var now = DateTime.UtcNow;
        // The server decides the window from the shelf life at receipt, whatever the page showed.
        var view = (await ClaimEvaluator.ForOrder(db, orderId!.Value, now, ct))[r.MaChiTietDonHang];
        if (exception)
            Guard.Require(view.ExceptionAllowed, view.Reason ?? "Không thể gửi báo cáo cho sản phẩm này.", 409);
        else
        {
            Guard.Require(view.CanFile, view.Reason ?? "Không thể gửi yêu cầu cho sản phẩm này.", 409);
            Guard.Require(view.Remedies.Contains(r.PhuongAnMongMuon!), "Sản phẩm này khi nhận còn hạn sử dụng dưới 7 ngày nên chỉ được yêu cầu hoàn tiền.", 400);
        }
        var c = new KhieuNai
        {
            MaChiTietDonHang = r.MaChiTietDonHang, MaNguoiMua = actor.Id, LoaiKhieuNai = r.LoaiKhieuNai, TieuDe = r.TieuDe, NoiDung = r.NoiDung,
            PhuongAnMongMuon = r.PhuongAnMongMuon, MaKhieuNaiGoc = view.ParentId,
            NhomHanSuDung = view.Band, SoNgayConHan = view.DaysLeftAtReceipt, ThoiGianNhanHang = view.ReceivedAt, HanGuiKhieuNai = view.Deadline,
        };
        if (exception)
        {
            // Not granted by anyone's say-so: an admin picks it up, may ask the seller or the buyer, and decides.
            c.TrangThai = "SUBMITTED";
            c.Tang = FeedbackRules.Tier2;
            c.LaNgoaiLe = true;
            c.LyDoNgoaiLe = r.LyDoNgoaiLe;
            c.HanTiepNhan = now + FeedbackRules.AcknowledgeWindow;
        }
        else
        {
            // A new request starts at tier 1 and waits for the seller straight away; no admin has to pick it up.
            c.TrangThai = "AWAITING_SELLER";
            c.Tang = FeedbackRules.Tier1;
            c.HanPhanHoiNguoiBan = now + FeedbackRules.SellerResponseWindow;
        }
        db.KhieuNai.Add(c);
        await db.SaveChangesAsync(ct);
        foreach (var image in images)
            db.HinhAnhKhieuNai.Add(new HinhAnhKhieuNai { MaKhieuNai = c.MaKhieuNai, Url = image, NguoiTaiLen = "BUYER" });
        Log(c.MaKhieuNai, null, c.TrangThai, "BUYER", actor.Id, exception
            ? $"Người mua báo cáo vấn đề đặc biệt: {ExceptionLabel(c.LyDoNgoaiLe)}."
            : $"Người mua yêu cầu: {ResolutionLabel(c.PhuongAnMongMuon)}.");
        await db.SaveChangesAsync(ct);
        var info = await ContextOf(c.MaChiTietDonHang, ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaTiepNhan,
            new { maKhieuNai = c.MaKhieuNai, maDonHang = info.MaDonHang });
        if (exception)
            notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiMoi, new { maKhieuNai = c.MaKhieuNai, maDonHang = info.MaDonHang, tenSanPham = info.TenSanPham });
        else
            notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.YeuCauDoiHoanMoi,
                new { maKhieuNai = c.MaKhieuNai, maDonHang = info.MaDonHang, tenSanPham = info.TenSanPham, phuongAn = ResolutionLabel(c.PhuongAnMongMuon).ToLowerInvariant(), han = Vn(c.HanPhanHoiNguoiBan!.Value) });
        return c;
    }

    private static string ExceptionLabel(string? code) => code switch
    {
        "HIDDEN_DEFECT" => "lỗi ẩn chỉ phát hiện sau khi mở bao bì hoặc sử dụng đúng hướng dẫn",
        "EXPIRY_MISMATCH" => "hạn sử dụng thực tế sai với thông tin đã công bố",
        "FOOD_SAFETY" => "sản phẩm có dấu hiệu mất an toàn thực phẩm",
        "EXPIRED_AT_DELIVERY" => "sản phẩm đã hết hạn sử dụng khi giao",
        "LEGAL" => "trường hợp pháp luật yêu cầu tiếp nhận",
        _ => "",
    };

    public async Task Status(RequestActor actor, int id, ComplaintStatusRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền xử lý khiếu nại.", 403);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.FindAsync([id], ct) ?? throw new ApiException(404, "Complaint not found.");
        var from = c.TrangThai;
        var to = r.TrangThai;
        // While a tier-1 request waits for the seller it is between the two sides; an admin joins only once it becomes a complaint.
        Guard.Require(!(c.Tang == FeedbackRules.Tier1 && from == "AWAITING_SELLER"), "Yêu cầu này đang chờ người bán phản hồi. Quản trị viên chỉ xử lý khi yêu cầu chuyển thành khiếu nại.", 409);
        var allowed = FeedbackRules.Next(from);
        Guard.Require(allowed.Contains(to), "Invalid complaint transition.", 409);
        Guard.Require(!string.IsNullOrWhiteSpace(r.LyDo), "Cần ghi rõ hướng dẫn hoặc kết quả xử lý.");
        var note = r.LyDo!.Trim();
        var now = DateTime.UtcNow;
        var notices = new List<Notice>();
        var info = await ContextOf(c.MaChiTietDonHang, ct);

        switch (to)
        {
            case "AWAITING_SELLER":
                // The seller is asked once. After they answered (or let the time run out) the complaint moves on.
                Guard.Require(!await db.LichSuKhieuNai.AnyAsync(h => h.MaKhieuNai == id && h.TrangThaiMoi == "AWAITING_SELLER", ct), "Người bán đã được hỏi ý kiến về khiếu nại này rồi.", 409);
                c.HanPhanHoiNguoiBan = now + FeedbackRules.SellerResponseWindow;
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiCanPhanHoi, new { maKhieuNai = id, han = Vn(c.HanPhanHoiNguoiBan.Value) }));
                // The buyer is told too, so they know why nothing is moving and what to expect.
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiChoNguoiBan, new { maKhieuNai = id, han = Vn(c.HanPhanHoiNguoiBan.Value) }));
                break;

            case "IN_REVIEW" when from == "AWAITING_SELLER":
                // The seller answering moves the complaint on by itself, so an admin only gets here once the time to answer has run out.
                if (c.HanPhanHoiNguoiBan is { } sellerDeadline)
                    Guard.Require(now >= sellerDeadline, $"Người bán vẫn còn thời gian phản hồi (đến {Vn(sellerDeadline)}).", 409);
                break;

            case "NEEDS_EVIDENCE":
                c.HanBoSungBangChung = now + FeedbackRules.EvidenceWindow;
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiCanBoSung, new { maKhieuNai = id, ghiChu = note, han = Vn(c.HanBoSungBangChung.Value) }));
                break;

            // The second case is a buyer's review of a rejection that the reviewing admin overturns: it is accepted afresh, and the seller then has the usual appeal window.
            case "ACCEPTED" when from == "IN_REVIEW" || (from == "APPEALED" && c.KhangNghiBoi == "BUYER"):
                if (from == "APPEALED")
                    await RequireIndependentReviewer(c, actor, ct);
                // The seller carries the cost of an acceptance, so they must have had the chance to answer first.
                Guard.Require(await db.LichSuKhieuNai.AnyAsync(h => h.MaKhieuNai == id && h.TrangThaiMoi == "AWAITING_SELLER", ct), "Cần chuyển khiếu nại cho người bán phản hồi trước khi chấp nhận.", 409);
                Guard.Require(r.PhuongAnXuLy is "REPLACE" or "FULL_REFUND", "Chọn cách giải quyết: đổi sản phẩm hoặc hoàn tiền.");
                c.LyDoTuChoi = null;
                c.PhuongAnXuLy = r.PhuongAnXuLy;
                c.MaNhanVienQuyetDinh = actor.Id;
                c.HanKhangNghi = now + FeedbackRules.AppealWindow;
                // A seller who already agreed has nothing to appeal, so there is no waiting period.
                var sellerAgreed = c.NguoiBanQuanDiem == "AGREE";
                c.NguoiBanChapNhanLuc = sellerAgreed ? now : null;
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaChapNhan, new { maKhieuNai = id, phuongAn = ResolutionLabel(c.PhuongAnXuLy), ghiChu = note, han = "" }));
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiDaChapNhan, new { maKhieuNai = id, phuongAn = ResolutionLabel(c.PhuongAnXuLy), ghiChu = note, han = sellerAgreed ? "" : Vn(c.HanKhangNghi.Value) }));
                break;

            case "ACCEPTED": // from APPEALED: the acceptance is upheld and cannot be appealed again
                await RequireIndependentReviewer(c, actor, ct);
                c.MaNhanVienQuyetDinh = actor.Id;
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiGiuKetQua, new { maKhieuNai = id, ghiChu = note }));
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiGiuKetQua, new { maKhieuNai = id, ghiChu = note }));
                break;

            case "REJECTED":
                if (from == "APPEALED")
                    await RequireIndependentReviewer(c, actor, ct);
                // The buyer may ask once for another admin to look again; a rejection that already went through that review is final.
                if (!(from == "APPEALED" && c.KhangNghiBoi == "BUYER"))
                    c.HanXemXetLaiNguoiMua = now + FeedbackRules.ReviewRequestWindow;
                c.LyDoTuChoi = note;
                c.PhuongAnXuLy = "REJECT";
                c.MaNhanVienQuyetDinh = actor.Id;
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiBiTuChoi, new { maKhieuNai = id, ghiChu = note }));
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiBiTuChoi, new { maKhieuNai = id, ghiChu = note }));
                break;

            case "RESOLVING":
                Guard.Require(c.PhuongAnXuLy is "REPLACE" or "PARTIAL_REFUND" or "FULL_REFUND", "Khiếu nại phải có phương án giải quyết trước khi xử lý.", 409);
                // Nothing is paid out or replaced while the seller can still appeal; the seller may also waive that right.
                if (!c.DaKhangNghi && c.NguoiBanChapNhanLuc == null && c.HanKhangNghi is { } appealDeadline)
                    Guard.Require(now >= appealDeadline, $"Người bán còn quyền kháng nghị đến {Vn(appealDeadline)}. Chỉ chuyển sang giải quyết khi hết hạn hoặc người bán đồng ý kết quả.", 409);
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDangGiaiQuyet, new { maKhieuNai = id, ghiChu = note }));
                // Resolving a refund opens exactly one refund record, which waits for the buyer's bank details.
                if (c.PhuongAnXuLy == "FULL_REFUND" && !await EnsureRefund(c, $"Hoàn tiền khiếu nại #{id}", ct))
                    Log(id, from, from, "SYSTEM", null, "Chưa tạo được yêu cầu hoàn tiền tự động (chưa có giao dịch đã thanh toán phù hợp). Quản trị viên cần tạo yêu cầu hoàn tiền thủ công.");
                break;

            case "RESOLVED":
                Guard.Require(c.PhuongAnXuLy is "REPLACE" or "PARTIAL_REFUND" or "FULL_REFUND", "Khiếu nại phải có phương án giải quyết trước khi xử lý.", 409);
                ExpectReturnedGoods(c);
                if (c.PhuongAnXuLy == "REPLACE")
                {
                    Guard.Require(c.DoiHangGiaoLuc != null, "Cần ghi nhận đã giao hàng đổi trước khi hoàn tất.", 409);
                    Guard.Require(c.DoiHangNhanLuc != null || c.DoiHangXacMinhLuc != null,
                        "Chờ người mua xác nhận đã nhận hàng đổi, hoặc xác minh việc giao hàng, trước khi hoàn tất. Quá hạn không có nghĩa là đã nhận.", 409);
                    // A refund records these when it succeeds; a replacement has no such moment, so it happens here, once.
                    await violations.RecordFromComplaint(id, ct);
                    await wallet.ChargeComplaintFee(id, await StoreOf(c.MaChiTietDonHang, ct), null, ct);
                }
                else
                {
                    Guard.Require(await db.HoanTien.AnyAsync(x => x.MaKhieuNai == id && x.TrangThai == "SUCCEEDED", ct)
                        && !await db.HoanTien.AnyAsync(x => x.MaKhieuNai == id && FeedbackRules.RefundInFlight.Contains(x.TrangThai), ct), "Chỉ hoàn tất sau khi giao dịch hoàn tiền thành công.", 409);
                    if (c.PhuongAnXuLy == "FULL_REFUND")
                    {
                        var value = await db.ChiTietDonHang.Where(x => x.MaChiTietDonHang == c.MaChiTietDonHang).Select(x => x.DonGia * x.SoLuong - x.GiamGiaNguoiBan - x.GiamGiaSan).SingleAsync(ct);
                        var refunded = await db.HoanTien.Where(x => x.MaChiTietDonHang == c.MaChiTietDonHang && x.TrangThai == "SUCCEEDED").SumAsync(x => (decimal?)x.SoTienHoan, ct) ?? 0;
                        Guard.Require(refunded >= value, "Chưa hoàn đủ tiền sản phẩm theo phương án hoàn toàn bộ.", 409);
                    }
                }
                c.NgayHoanTat = now;
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaGiaiQuyet, new { maKhieuNai = id, ghiChu = note }));
                break;

            case "CLOSED":
                if (from == "REJECTED" && c.HanXemXetLaiNguoiMua is { } reviewBy && !c.NguoiMuaKhangNghi)
                    Guard.Require(now >= reviewBy, $"Người mua còn quyền yêu cầu xem xét lại đến {Vn(reviewBy)}. Chỉ đóng khi hết hạn.", 409);
                if (from == "RESOLVING")
                    // Closing a stuck complaint (e.g. the transfer failed for good) is allowed, but not while money is still in flight.
                    Guard.Require(!await db.HoanTien.AnyAsync(x => x.MaKhieuNai == id && FeedbackRules.RefundInFlight.Contains(x.TrangThai), ct),
                        "Còn yêu cầu hoàn tiền đang xử lý. Hãy xác nhận hoặc đánh dấu thất bại trước khi đóng khiếu nại.", 409);
                c.NgayHoanTat ??= now;
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaDong, new { maKhieuNai = id, ghiChu = note }));
                break;
        }

        Log(id, from, to, "STAFF", actor.Id, note);
        if (to == "IN_REVIEW")
            notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDangXemXet, new { maKhieuNai = id, maDonHang = info.MaDonHang }));
        c.TrangThai = to;
        c.MaNhanVienPhuTrach = actor.Id;
        c.NgayTiepNhan ??= now;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        Send(notices);
    }

    private static string ResolutionLabel(string? code) => code switch
    {
        "REPLACE" => "Đổi trả",
        "PARTIAL_REFUND" => "Hoàn tiền một phần",
        "FULL_REFUND" => "Hoàn tiền",
        _ => "",
    };

    private async Task<int> StoreOf(int maChiTietDonHang, CancellationToken ct) =>
        await (from line in db.ChiTietDonHang join o in db.DonHang on line.MaDonHang equals o.MaDonHang where line.MaChiTietDonHang == maChiTietDonHang select o.MaCuaHang).SingleAsync(ct);

    // An appeal is reviewed by someone other than whoever accepted the complaint, whenever there is anyone else to do it.
    private async Task RequireIndependentReviewer(KhieuNai c, RequestActor actor, CancellationToken ct)
    {
        if (c.MaNhanVienQuyetDinh == actor.Id)
            Guard.Require(!await OtherApproverExists(actor.Id, ct), "Khiếu nại này do chính bạn quyết định. Cần quản trị viên khác xem xét kháng nghị.", 403);
    }

    // --- Seller ---

    private async Task<KhieuNai> OwnedBySeller(RequestActor actor, int id, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Seller", "Chỉ người bán của cửa hàng được thực hiện thao tác này.", 403);
        return await Accessible(actor).SingleOrDefaultAsync(x => x.MaKhieuNai == id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
    }

    // Seller files go in the same table as the buyer's; a URL may exist only once per complaint, and the seller's own cap is 10.
    private async Task AddSellerImages(int id, string[] images, CancellationToken ct)
    {
        var existing = await db.HinhAnhKhieuNai.Where(x => x.MaKhieuNai == id).Select(x => new { x.Url, x.NguoiTaiLen }).ToListAsync(ct);
        var sellerCount = existing.Count(x => x.NguoiTaiLen == "SELLER");
        var fresh = images.Where(url => existing.All(x => x.Url != url)).ToArray();
        Guard.Require(sellerCount + fresh.Length <= 10, "Người bán được đính kèm tối đa 10 ảnh cho mỗi khiếu nại.");
        foreach (var image in fresh)
            db.HinhAnhKhieuNai.Add(new HinhAnhKhieuNai { MaKhieuNai = id, Url = image, NguoiTaiLen = "SELLER" });
    }

    public async Task SellerResponse(RequestActor actor, int id, ComplaintSellerResponseRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Seller", "Chỉ người bán của cửa hàng được phản hồi khiếu nại.", 403);
        Guard.Require(r.QuanDiem is "AGREE" or "DISAGREE", "Chọn quan điểm của bạn: đồng ý hoặc không đồng ý.");
        var note = r.NoiDung?.Trim() ?? "";
        string[] images;
        if (r.QuanDiem == "AGREE")
        {
            // Agreeing: an explanation and photos are optional.
            images = FeedbackRules.Images(r.HinhAnh);
        }
        else
        {
            // Disagreeing: whoever claims must prove it, so a reason and at least one photo/video are required.
            Guard.Require(note.Length >= 10, "Nêu rõ lý do bạn không đồng ý (ít nhất 10 ký tự).");
            images = FeedbackRules.RequiredEvidence(r.HinhAnh);
        }
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await OwnedBySeller(actor, id, ct);
        Guard.Require(c.TrangThai == "AWAITING_SELLER", "Khiếu nại hiện không chờ người bán phản hồi.", 409);
        var now = DateTime.UtcNow;
        Guard.Require(c.HanPhanHoiNguoiBan == null || now <= c.HanPhanHoiNguoiBan, "Đã quá hạn phản hồi khiếu nại này.", 409);
        var tier1 = c.Tang == FeedbackRules.Tier1;
        // On a tier-1 request the seller can only accept what the buyer asked for; the older flow lets the seller propose.
        var remedy = tier1 ? c.PhuongAnMongMuon ?? r.PhuongAnDeNghi : r.PhuongAnDeNghi;
        if (r.QuanDiem == "AGREE")
            Guard.Require(remedy is "REPLACE" or "FULL_REFUND", "Chọn cách xử lý bạn đề nghị: đổi sản phẩm hoặc hoàn tiền.");
        var text = r.QuanDiem == "AGREE"
            ? $"Người bán đồng ý {(tier1 ? "yêu cầu" : "với khiếu nại và đề nghị")}: {ResolutionLabel(remedy)}." + (note.Length > 0 ? " " + note : "")
            : "Người bán không đồng ý. " + note;
        await AddSellerImages(id, images, ct);
        c.NguoiBanQuanDiem = r.QuanDiem;
        c.NguoiBanDeNghi = r.QuanDiem == "AGREE" ? remedy : null;
        var info = await ContextOf(c.MaChiTietDonHang, ct);
        var notices = new List<Notice>();
        if (!tier1)
        {
            Log(id, c.TrangThai, "IN_REVIEW", "SELLER", actor.Id, text);
            c.TrangThai = "IN_REVIEW";
            notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiNguoiBanPhanHoi, new { maKhieuNai = id, quanDiem = r.QuanDiem }));
        }
        else if (r.QuanDiem == "AGREE")
        {
            // Both sides agree: it is settled between them, with no admin decision, appeal window, fee or violation points.
            Log(id, c.TrangThai, "RESOLVING", "SELLER", actor.Id, text);
            c.TrangThai = "RESOLVING";
            c.PhuongAnXuLy = remedy;
            c.NguoiBanChapNhanLuc = now;
            string guide;
            if (remedy == "REPLACE")
            {
                c.HanGiaoHangDoi = now + FeedbackRules.ReplacementShipWindow;
                guide = $"Cửa hàng sẽ giao hàng đổi cho bạn trước {Vn(c.HanGiaoHangDoi.Value)}.";
            }
            else
            {
                var created = await EnsureRefund(c, "Hoàn tiền theo yêu cầu #" + id + " (người bán đồng ý)", ct);
                guide = created ? "Sàn sẽ hoàn tiền vào Ví StillGood của bạn sau khi quản trị viên xác nhận." : "Quản trị viên sẽ tạo yêu cầu hoàn tiền vào Ví StillGood của bạn.";
                if (!created)
                    Log(id, "RESOLVING", "RESOLVING", "SYSTEM", null, "Chưa tạo được yêu cầu hoàn tiền tự động (chưa có giao dịch đã thanh toán phù hợp). Quản trị viên cần tạo yêu cầu hoàn tiền thủ công.");
            }
            notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.YeuCauNguoiBanDongY, new { maKhieuNai = id, phuongAn = ResolutionLabel(remedy), ghiChu = guide }));
        }
        else
        {
            Log(id, c.TrangThai, "IN_REVIEW", "SELLER", actor.Id, text);
            Escalate(c, "SELLER_DISAGREE", now);
            const string why = "Người bán không đồng ý với yêu cầu.";
            notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = why }));
            notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = why }));
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        Send(notices);
    }

    // Tier 1 becomes tier 2. Evidence and history stay on the same record, and nothing is charged to the store here:
    // fee and violation points follow only an admin's acceptance and the settlement that comes after it.
    private static void Escalate(KhieuNai c, string reason, DateTime now)
    {
        if (c.Tang == FeedbackRules.Tier2 && c.LenTangLuc != null)
            return;
        c.Tang = FeedbackRules.Tier2;
        c.LenTangLuc = now;
        c.LenTangLyDo = reason;
        c.HanTiepNhan = now + FeedbackRules.AcknowledgeWindow;
        c.TrangThai = "IN_REVIEW";
    }

    // A tier-1 request that both sides settled is finished without an admin: resolved, then closed.
    internal static void CompleteTier1(V2DbContext db, KhieuNai c, DateTime now, string who, int? whoId, string note)
    {
        db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = c.MaKhieuNai, TrangThaiCu = c.TrangThai, TrangThaiMoi = "RESOLVED", NguoiThucHienLoai = who, NguoiThucHienId = whoId, GhiChu = note });
        db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = c.MaKhieuNai, TrangThaiCu = "RESOLVED", TrangThaiMoi = "CLOSED", NguoiThucHienLoai = "SYSTEM", GhiChu = "Yêu cầu đã được giải quyết xong nên hồ sơ tự đóng." });
        c.TrangThai = "CLOSED";
        c.NgayHoanTat = now;
        ExpectReturnedGoods(c);
    }

    // Creates the one refund a tier-1 refund request needs. Returns false when it cannot be created automatically
    // (no paid transaction, or the amount does not fit), and true when it was created or already exists, so repeating it is safe.
    private async Task<bool> EnsureRefund(KhieuNai c, string reason, CancellationToken ct)
    {
        if (await db.HoanTien.AnyAsync(x => x.MaKhieuNai == c.MaKhieuNai && FeedbackRules.RefundReserved.Contains(x.TrangThai), ct)
            || db.HoanTien.Local.Any(x => x.MaKhieuNai == c.MaKhieuNai && FeedbackRules.RefundReserved.Contains(x.TrangThai)))
            return true;
        var line = await (from l in db.ChiTietDonHang
                          join o in db.DonHang on l.MaDonHang equals o.MaDonHang
                          where l.MaChiTietDonHang == c.MaChiTietDonHang
                          select new { l.MaChiTietDonHang, l.DonGia, l.SoLuong, l.GiamGiaNguoiBan, l.GiamGiaSan, o.MaNhomDonHang }).SingleAsync(ct);
        var payment = await db.GiaoDichThanhToan.SingleOrDefaultAsync(x => x.MaNhomDonHang == line.MaNhomDonHang, ct);
        if (payment is not { TrangThai: "PAID" or "PARTIALLY_REFUNDED" })
            return false;
        // What the buyer actually paid for the line: list price minus the vouchers allocated to it.
        var value = line.DonGia * line.SoLuong - line.GiamGiaNguoiBan - line.GiamGiaSan;
        var reserved = await db.HoanTien.Where(x => x.MaGiaoDich == payment.MaGiaoDich && FeedbackRules.RefundReserved.Contains(x.TrangThai)).SumAsync(x => (decimal?)x.SoTienHoan, ct) ?? 0;
        if (value > payment.SoTien - reserved)
            return false;
        // The refund goes to the buyer's StillGood wallet: there is nothing to collect from the buyer, and the platform credits it
        // when staff confirm (RefundService.Status).
        db.HoanTien.Add(new HoanTien
        {
            MaGiaoDich = payment.MaGiaoDich, MaChiTietDonHang = line.MaChiTietDonHang, MaKhieuNai = c.MaKhieuNai, MaYeuCauHoan = Guid.NewGuid().ToString(),
            LyDo = reason, SoTienHoan = value, SoLuongHoan = line.SoLuong, TrangThai = "PENDING", HinhThucHoan = "WALLET", YeuCauNganHang = false,
        });
        return true;
    }

    // The seller accepts the result, so the buyer does not have to wait out the appeal period.
    public async Task SellerAcceptResult(RequestActor actor, int id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await OwnedBySeller(actor, id, ct);
        Guard.Require(c.TrangThai == "ACCEPTED" && !c.DaKhangNghi, "Khiếu nại hiện không ở bước chờ người bán xác nhận kết quả.", 409);
        Guard.Require(c.NguoiBanChapNhanLuc == null, "Bạn đã đồng ý kết quả này.", 409);
        c.NguoiBanChapNhanLuc = DateTime.UtcNow;
        Log(id, c.TrangThai, c.TrangThai, "SELLER", actor.Id, "Người bán đồng ý với kết quả và không kháng nghị.");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task Appeal(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Seller", "Chỉ người bán của cửa hàng được kháng nghị.", 403);
        Guard.Require(!string.IsNullOrWhiteSpace(r.NoiDung), "Nhập lý do kháng nghị.");
        var images = FeedbackRules.Images(r.HinhAnh);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await OwnedBySeller(actor, id, ct);
        Guard.Require(c.TrangThai == "ACCEPTED", "Chỉ kháng nghị được khi khiếu nại đã được chấp nhận và chưa bắt đầu giải quyết.", 409);
        Guard.Require(!c.DaKhangNghi, "Mỗi khiếu nại chỉ được kháng nghị một lần.", 409);
        Guard.Require(c.NguoiBanChapNhanLuc == null, "Bạn đã đồng ý kết quả nên không thể kháng nghị.", 409);
        Guard.Require(c.HanKhangNghi != null && DateTime.UtcNow <= c.HanKhangNghi, "Đã quá hạn kháng nghị.", 409);
        await AddSellerImages(id, images, ct);
        Log(id, c.TrangThai, "APPEALED", "SELLER", actor.Id, r.NoiDung.Trim());
        c.TrangThai = "APPEALED";
        c.DaKhangNghi = true;
        c.KhangNghiBoi = "SELLER";
        var buyer = c.MaNguoiMua;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Buyer, buyer, NotificationEvents.KhieuNaiDangKhangNghi, new { maKhieuNai = id });
    }

    // --- Replacement goods ---

    public async Task Replacement(RequestActor actor, int id, ComplaintReplacementRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin" or "Seller", "Không có quyền ghi nhận giao hàng đổi.", 403);
        var bySeller = actor.Role == "Seller";
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = bySeller ? await OwnedBySeller(actor, id, ct) : await db.KhieuNai.FindAsync([id], ct) ?? throw new ApiException(404, "Complaint not found.");
        // The seller hands over replacements only for a tier-1 request; once it is a complaint the admin records the hand-over.
        Guard.Require(!bySeller || c.Tang == FeedbackRules.Tier1, "Hồ sơ đã chuyển cho quản trị viên; việc giao hàng đổi do quản trị viên ghi nhận.", 403);
        Guard.Require(c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE", "Chỉ ghi nhận giao hàng đổi cho khiếu nại đang giải quyết bằng phương án đổi sản phẩm.", 409);
        Guard.Require(c.DoiHangNhanLuc == null && c.DoiHangXacMinhLuc == null, "Việc nhận hàng đổi đã được xác nhận.", 409);
        Guard.Require(c.DoiHangChuaNhanLuc == null, "Người mua đã báo chưa nhận được hàng đổi. Chờ quản trị viên xác minh.", 409);
        var note = r.GhiChu.Trim();
        var code = string.IsNullOrWhiteSpace(r.MaVanDon) ? null : r.MaVanDon.Trim();
        // The replacement must be real goods with a real expiry date, so a follow-up request can be judged by it.
        Guard.Require(r.HanSuDungHangDoi != null, "Nhập hạn sử dụng của sản phẩm thay thế.");
        var replacementExpiry = r.HanSuDungHangDoi!.Value.Date.AddHours(-7);
        Guard.Require(replacementExpiry > DateTime.UtcNow, "Sản phẩm thay thế phải còn hạn sử dụng.");
        c.DoiHangHanSuDung = replacementExpiry;
        c.DoiHangMaLo = string.IsNullOrWhiteSpace(r.MaLoHangDoi) ? null : r.MaLoHangDoi.Trim();
        c.DoiHangGiaoLuc ??= DateTime.UtcNow;
        c.DoiHangMaVanDon = code;
        c.DoiHangGhiChu = note;
        c.DoiHangHinhThuc = r.HinhThuc ?? "SHIP";
        if (!bySeller)
            c.MaNhanVienPhuTrach = actor.Id;
        var how = c.DoiHangHinhThuc == "HAND" ? "Đã trao hàng đổi trực tiếp" : "Đã gửi hàng đổi";
        Log(id, c.TrangThai, c.TrangThai, bySeller ? "SELLER" : "STAFF", actor.Id, code == null ? $"{how}. {note}" : $"{how} (mã vận đơn {code}). {note}");
        var buyer = c.MaNguoiMua;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Buyer, buyer, NotificationEvents.KhieuNaiDoiHang, new { maKhieuNai = id, ghiChu = note });
    }

    public async Task ConfirmReplacement(RequestActor actor, int id, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được xác nhận đã nhận hàng đổi.", 403);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE" && c.DoiHangGiaoLuc != null, "Khiếu nại hiện không chờ xác nhận nhận hàng đổi.", 409);
        Guard.Require(c.DoiHangNhanLuc == null, "Bạn đã xác nhận nhận hàng đổi.", 409);
        Guard.Require(c.DoiHangXacMinhLuc == null, "Quản trị viên đã xác minh việc giao hàng này.", 409);
        var now = DateTime.UtcNow;
        c.DoiHangNhanLuc = now;
        Log(id, c.TrangThai, c.TrangThai, "BUYER", actor.Id, "Người mua xác nhận đã nhận hàng đổi.");
        var done = c.Tang == FeedbackRules.Tier1;
        // A tier-1 request ends here; a complaint still waits for the admin to mark it resolved and close it.
        if (done)
            CompleteTier1(db, c, now, "BUYER", actor.Id, "Người mua đã nhận hàng đổi.");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        if (done)
            notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaGiaiQuyet, new { maKhieuNai = id, ghiChu = "Bạn đã xác nhận nhận hàng đổi." });
    }

    // The buyer says the replacement never arrived. Nothing is assumed either way: an admin verifies and decides.
    public async Task ReplacementNotReceived(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được báo chưa nhận hàng đổi.", 403);
        var note = r.NoiDung?.Trim() ?? "";
        Guard.Require(note.Length >= 10, "Mô tả rõ tình trạng (ít nhất 10 ký tự), ví dụ chưa thấy ai giao hoặc hàng giao không đúng.");
        var images = FeedbackRules.Images(r.HinhAnh);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE" && c.DoiHangGiaoLuc != null, "Khiếu nại hiện không chờ xác nhận nhận hàng đổi.", 409);
        Guard.Require(c.DoiHangNhanLuc == null && c.DoiHangXacMinhLuc == null, "Việc nhận hàng đổi đã được xác nhận.", 409);
        Guard.Require(c.DoiHangChuaNhanLuc == null, "Bạn đã báo chưa nhận được hàng đổi. Quản trị viên đang xác minh.", 409);
        await AddBuyerImages(id, images, ct);
        c.DoiHangChuaNhanLuc = DateTime.UtcNow;
        c.DoiHangChuaNhanGhiChu = note.Length > 500 ? note[..500] : note;
        Log(id, c.TrangThai, c.TrangThai, "BUYER", actor.Id, "Người mua báo chưa nhận được hàng đổi. " + note);
        var info = await ContextOf(c.MaChiTietDonHang, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiChuaNhanHangDoi, new { maKhieuNai = id, ghiChu = note });
    }

    // Staff settle a replacement that was reported missing or that nobody confirmed in time. Each result needs a note;
    // "received" also needs evidence, so a delivery is never declared by timeout or by one side's word alone.
    public async Task VerifyReplacement(RequestActor actor, int id, ComplaintReplacementVerifyRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền xác minh việc giao hàng đổi.", 403);
        var note = r.GhiChu.Trim();
        Guard.Require(note.Length >= 10, "Ghi rõ căn cứ xác minh (ít nhất 10 ký tự).");
        var proof = FeedbackRules.HttpsUrl(r.BangChungUrl);
        if (r.KetQua == "RECEIVED")
            Guard.Require(proof != null, "Cần đính kèm bằng chứng người mua đã nhận hàng (ảnh chụp tin nhắn, biên nhận…).");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.FindAsync([id], ct) ?? throw new ApiException(404, "Complaint not found.");
        Guard.Require(c.TrangThai == "RESOLVING" && c.PhuongAnXuLy == "REPLACE" && c.DoiHangGiaoLuc != null, "Khiếu nại hiện không có hàng đổi cần xác minh.", 409);
        Guard.Require(c.DoiHangNhanLuc == null && c.DoiHangXacMinhLuc == null, "Việc nhận hàng đổi đã được xác nhận.", 409);
        var now = DateTime.UtcNow;
        Guard.Require(c.DoiHangChuaNhanLuc != null || c.DoiHangQuaHanLuc != null || now >= c.DoiHangGiaoLuc!.Value + FeedbackRules.ReplacementConfirmWindow,
            "Chỉ xác minh khi người mua báo chưa nhận hoặc đã quá hạn xác nhận.", 409);
        var info = await ContextOf(c.MaChiTietDonHang, ct);
        var notices = new List<Notice>();
        var done = false;
        switch (r.KetQua)
        {
            case "RECEIVED":
                c.DoiHangXacMinhLuc = now;
                c.DoiHangXacMinhGhiChu = note.Length > 500 ? note[..500] : note;
                c.DoiHangXacMinhUrl = proof;
                c.MaNhanVienXacMinh = actor.Id;
                Log(id, c.TrangThai, c.TrangThai, "STAFF", actor.Id, "Quản trị viên xác minh hàng đổi đã được giao. " + note);
                done = c.Tang == FeedbackRules.Tier1;
                if (done)
                    CompleteTier1(db, c, now, "STAFF", actor.Id, "Quản trị viên xác minh hàng đổi đã được giao.");
                var received = new { maKhieuNai = id, ghiChu = "Quản trị viên xác minh hàng đổi đã được giao. " + note };
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiXacMinhHangDoi, received));
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiXacMinhHangDoi, received));
                break;
            case "REDELIVER":
                ClearReplacementDelivery(c);
                if (c.Tang == FeedbackRules.Tier1)
                    c.HanGiaoHangDoi = now + FeedbackRules.ReplacementShipWindow;
                Log(id, c.TrangThai, c.TrangThai, "STAFF", actor.Id, "Quản trị viên yêu cầu giao lại hàng đổi. " + note);
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiCanGiaoHangDoi,
                    new { maKhieuNai = id, ghiChu = note, han = c.HanGiaoHangDoi is { } due ? Vn(due) : "thời hạn quản trị viên đưa ra" }));
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiXacMinhHangDoi, new { maKhieuNai = id, ghiChu = "Hàng đổi chưa đến tay bạn, cửa hàng được yêu cầu giao lại. " + note }));
                break;
            default: // REFUND: the replacement failed, so the buyer is refunded in full instead
                ClearReplacementDelivery(c);
                c.PhuongAnXuLy = "FULL_REFUND";
                c.HanGiaoHangDoi = null;
                // The store failed to deliver what it agreed to, so from here it is a complaint decided by an admin.
                if (c.Tang == FeedbackRules.Tier1)
                {
                    c.Tang = FeedbackRules.Tier2;
                    c.LenTangLuc = now;
                    c.LenTangLyDo = "REPLACEMENT_NOT_DELIVERED";
                    c.MaNhanVienQuyetDinh = actor.Id;
                }
                var created = await EnsureRefund(c, $"Hoàn tiền thay cho hàng đổi không giao được (khiếu nại #{id})", ct);
                Log(id, c.TrangThai, c.TrangThai, "STAFF", actor.Id, "Hàng đổi không giao được, chuyển sang hoàn tiền. " + note + (created ? "" : " Chưa tạo được yêu cầu hoàn tiền tự động, cần tạo thủ công."));
                var refundNote = new { maKhieuNai = id, ghiChu = "Hàng đổi không giao được nên chuyển sang hoàn tiền. " + note };
                notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiXacMinhHangDoi, refundNote));
                notices.Add(new(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiXacMinhHangDoi, refundNote));
                break;
        }
        c.MaNhanVienPhuTrach = actor.Id;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        if (done)
            notices.Add(new(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaGiaiQuyet, new { maKhieuNai = id, ghiChu = "Hàng đổi đã được xác minh là đã giao." }));
        Send(notices);
    }

    // After a failed hand-over the replacement starts again from nothing; the history keeps what was recorded.
    private static void ClearReplacementDelivery(KhieuNai c)
    {
        c.DoiHangGiaoLuc = null;
        c.DoiHangMaVanDon = null;
        c.DoiHangGhiChu = null;
        c.DoiHangHinhThuc = null;
        c.DoiHangHanSuDung = null;
        c.DoiHangMaLo = null;
        c.DoiHangChuaNhanLuc = null;
        c.DoiHangChuaNhanGhiChu = null;
        c.DoiHangQuaHanLuc = null;
    }

    // The buyer takes a request back. Allowed only until something irreversible has happened (see FeedbackRules.CanWithdraw);
    // it costs the store nothing, and the buyer may file once more for the same product.
    public async Task Withdraw(RequestActor actor, int id, ComplaintWithdrawRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được rút yêu cầu.", 403);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        var refundStarted = await db.HoanTien.AnyAsync(x => x.MaKhieuNai == id && (x.TrangThai == "PROCESSING" || x.TrangThai == "SUCCEEDED"), ct);
        Guard.Require(FeedbackRules.CanWithdraw(c.TrangThai, c.Tang, c.DoiHangGiaoLuc != null, refundStarted),
            "Không thể rút yêu cầu ở bước này: quyết định đã được đưa ra hoặc việc đổi/hoàn đã bắt đầu.", 409);
        var now = DateTime.UtcNow;
        // A refund the system created for the agreement but nobody has started paying is cancelled with the request.
        foreach (var pending in await db.HoanTien.Where(x => x.MaKhieuNai == id && (x.TrangThai == "PENDING" || x.TrangThai == "AWAITING_BANK_INFO")).ToListAsync(ct))
            pending.TrangThai = "CANCELLED";
        var reason = r?.LyDo?.Trim();
        Log(id, c.TrangThai, "CLOSED", "BUYER", actor.Id, string.IsNullOrEmpty(reason) ? "Người mua rút yêu cầu." : "Người mua rút yêu cầu. " + reason);
        c.TrangThai = "CLOSED";
        c.LyDoDong = "WITHDRAWN";
        c.NgayHoanTat = now;
        var info = await ContextOf(c.MaChiTietDonHang, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiDaRut, new { maKhieuNai = id });
    }

    // The buyer asks, once and within the review window, for another admin to look at a rejection again.
    public async Task RequestReview(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được yêu cầu xem xét lại.", 403);
        var note = r.NoiDung?.Trim() ?? "";
        Guard.Require(note.Length >= 10, "Nêu rõ lý do bạn không đồng ý với kết quả (ít nhất 10 ký tự).");
        var images = FeedbackRules.Images(r.HinhAnh);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        Guard.Require(c.TrangThai == "REJECTED", "Chỉ yêu cầu xem xét lại được khi khiếu nại bị từ chối.", 409);
        Guard.Require(!c.NguoiMuaKhangNghi, "Mỗi khiếu nại chỉ được yêu cầu xem xét lại một lần.", 409);
        Guard.Require(c.HanXemXetLaiNguoiMua != null && DateTime.UtcNow <= c.HanXemXetLaiNguoiMua, "Đã quá hạn yêu cầu xem xét lại.", 409);
        await AddBuyerImages(id, images, ct);
        Log(id, c.TrangThai, "APPEALED", "BUYER", actor.Id, note);
        c.TrangThai = "APPEALED";
        c.NguoiMuaKhangNghi = true;
        c.KhangNghiBoi = "BUYER";
        var info = await ContextOf(c.MaChiTietDonHang, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        notifications.SendNotification(NotificationRouting.Seller, info.MaNguoiBan, NotificationEvents.KhieuNaiNguoiMuaXemXetLai, new { maKhieuNai = id });
    }

    private async Task AddBuyerImages(int id, string[] images, CancellationToken ct)
    {
        var existing = await db.HinhAnhKhieuNai.Where(x => x.MaKhieuNai == id).Select(x => new { x.Url, x.NguoiTaiLen }).ToListAsync(ct);
        Guard.Require(existing.Where(x => x.NguoiTaiLen == "BUYER").Select(x => x.Url).Union(images).Count() <= 10, "Mỗi khiếu nại được lưu tối đa 10 ảnh của người mua.");
        foreach (var image in images.Where(url => existing.All(x => x.Url != url)))
            db.HinhAnhKhieuNai.Add(new HinhAnhKhieuNai { MaKhieuNai = id, Url = image, NguoiTaiLen = "BUYER" });
    }

    // --- Deadlines (called periodically by ComplaintDeadlineWorker) ---

    public async Task ProcessDeadlines(DateTime now, CancellationToken ct)
    {
        var evidenceIds = await db.KhieuNai.AsNoTracking().Where(x => x.TrangThai == "NEEDS_EVIDENCE" && x.HanBoSungBangChung != null && x.HanBoSungBangChung < now)
            .Select(x => x.MaKhieuNai).Take(200).ToListAsync(ct);
        foreach (var id in evidenceIds)
        {
            db.ChangeTracker.Clear();
            var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.TrangThai == "NEEDS_EVIDENCE" && x.HanBoSungBangChung != null && x.HanBoSungBangChung < now, ct);
            if (c == null)
                continue;
            const string note = "Quá hạn bổ sung bằng chứng nên khiếu nại được tự động đóng.";
            db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = id, TrangThaiCu = c.TrangThai, TrangThaiMoi = "CLOSED", NguoiThucHienLoai = "SYSTEM", GhiChu = note });
            c.TrangThai = "CLOSED";
            c.LyDoDong = "EVIDENCE_TIMEOUT";
            c.NgayHoanTat ??= now;
            if (await TrySave(ct))
                notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDaDong, new { maKhieuNai = id, ghiChu = note });
        }

        var sellerIds = await db.KhieuNai.AsNoTracking().Where(x => x.TrangThai == "AWAITING_SELLER" && x.HanPhanHoiNguoiBan != null && x.HanPhanHoiNguoiBan < now)
            .Select(x => x.MaKhieuNai).Take(200).ToListAsync(ct);
        foreach (var id in sellerIds)
        {
            db.ChangeTracker.Clear();
            var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.TrangThai == "AWAITING_SELLER" && x.HanPhanHoiNguoiBan != null && x.HanPhanHoiNguoiBan < now, ct);
            if (c == null)
                continue;
            if (c.Tang == FeedbackRules.Tier1)
            {
                // Silence is not an admission of fault: the request only becomes a complaint for an admin to decide, with nothing charged yet.
                const string silent = "Người bán không phản hồi trong 24 giờ nên yêu cầu chuyển thành khiếu nại cho quản trị viên.";
                db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = id, TrangThaiCu = c.TrangThai, TrangThaiMoi = "IN_REVIEW", NguoiThucHienLoai = "SYSTEM", GhiChu = silent });
                Escalate(c, "SELLER_TIMEOUT", now);
                var store = (await ContextOf(c.MaChiTietDonHang, ct)).MaNguoiBan;
                if (await TrySave(ct))
                {
                    notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = silent });
                    notifications.SendNotification(NotificationRouting.Seller, store, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = silent });
                }
                continue;
            }
            db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = id, TrangThaiCu = c.TrangThai, TrangThaiMoi = "IN_REVIEW", NguoiThucHienLoai = "SYSTEM", GhiChu = "Người bán không phản hồi trong thời hạn. Quản trị viên sẽ quyết định theo thông tin hiện có." });
            c.TrangThai = "IN_REVIEW";
            if (await TrySave(ct))
                notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiNguoiBanQuaHan, new { maKhieuNai = id });
        }

        // The seller agreed to replace the goods but never recorded the hand-over: the request becomes a complaint.
        var shipIds = await db.KhieuNai.AsNoTracking().Where(x => x.TrangThai == "RESOLVING" && x.Tang == FeedbackRules.Tier1 && x.PhuongAnXuLy == "REPLACE" && x.DoiHangGiaoLuc == null && x.HanGiaoHangDoi != null && x.HanGiaoHangDoi < now)
            .Select(x => x.MaKhieuNai).Take(200).ToListAsync(ct);
        foreach (var id in shipIds)
        {
            db.ChangeTracker.Clear();
            var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == id && x.TrangThai == "RESOLVING" && x.Tang == FeedbackRules.Tier1 && x.DoiHangGiaoLuc == null && x.HanGiaoHangDoi != null && x.HanGiaoHangDoi < now, ct);
            if (c == null)
                continue;
            const string late = "Người bán đã đồng ý đổi hàng nhưng không giao trong 5 ngày nên yêu cầu chuyển thành khiếu nại cho quản trị viên.";
            db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = id, TrangThaiCu = c.TrangThai, TrangThaiMoi = "IN_REVIEW", NguoiThucHienLoai = "SYSTEM", GhiChu = late });
            Escalate(c, "REPLACEMENT_OVERDUE", now);
            // The seller's earlier agreement stays on record, but the agreed remedy is not delivered, so the admin chooses afresh.
            c.PhuongAnXuLy = null;
            c.NguoiBanChapNhanLuc = null;
            c.HanGiaoHangDoi = null;
            var store = (await ContextOf(c.MaChiTietDonHang, ct)).MaNguoiBan;
            if (await TrySave(ct))
            {
                notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = late });
                notifications.SendNotification(NotificationRouting.Seller, store, NotificationEvents.YeuCauLenKhieuNai, new { maKhieuNai = id, ghiChu = late });
            }
        }

        // The buyer has not answered about a replacement for too long. Not treated as received: an admin must verify it (flagged once).
        var quietIds = await db.KhieuNai.AsNoTracking().Where(x => x.TrangThai == "RESOLVING" && x.PhuongAnXuLy == "REPLACE" && x.DoiHangGiaoLuc != null && x.DoiHangNhanLuc == null && x.DoiHangXacMinhLuc == null && x.DoiHangQuaHanLuc == null && x.DoiHangChuaNhanLuc == null)
            .Select(x => new { x.MaKhieuNai, x.DoiHangGiaoLuc }).ToListAsync(ct);
        foreach (var due in quietIds.Where(x => now >= x.DoiHangGiaoLuc!.Value + FeedbackRules.ReplacementConfirmWindow).Take(200))
        {
            db.ChangeTracker.Clear();
            var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == due.MaKhieuNai && x.TrangThai == "RESOLVING" && x.DoiHangNhanLuc == null && x.DoiHangXacMinhLuc == null && x.DoiHangQuaHanLuc == null && x.DoiHangChuaNhanLuc == null, ct);
            if (c == null)
                continue;
            c.DoiHangQuaHanLuc = now;
            db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = c.MaKhieuNai, TrangThaiCu = c.TrangThai, TrangThaiMoi = c.TrangThai, NguoiThucHienLoai = "SYSTEM", GhiChu = "Quá 5 ngày người mua chưa xác nhận đã nhận hàng đổi. Không tự coi là đã nhận: cần quản trị viên xác minh." });
            if (await TrySave(ct))
                notifications.SendNotification(NotificationRouting.Buyer, c.MaNguoiMua, NotificationEvents.KhieuNaiDoiHangQuaHan, new { maKhieuNai = c.MaKhieuNai });
        }
        db.ChangeTracker.Clear();
    }

    // Someone else changed the complaint between the read and the write (a buyer sent evidence, an admin acted): leave it to them.
    private async Task<bool> TrySave(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            return false;
        }
    }

}
