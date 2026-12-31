using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Promotions;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class RefundService(V2DbContext db, IWalletService wallet, IBuyerWalletService buyerWallet, IViolationService violations, INotificationService notifications) : IRefundService
{
    private static readonly Dictionary<string, string[]> Next = new()
    {
        // Waiting for the buyer's bank details: nobody can pay it yet, so it can only be called off.
        ["AWAITING_BANK_INFO"] = ["CANCELLED"],
        ["PENDING"] = ["PROCESSING", "FAILED"],
        ["PROCESSING"] = ["SUCCEEDED", "FAILED"],
    };

    // A wallet refund has no transfer to start or watch: it is either credited to the buyer's wallet or it failed.
    private static readonly Dictionary<string, string[]> NextToWallet = new()
    {
        ["PENDING"] = ["SUCCEEDED", "FAILED"],
    };

    public async Task<object> Get(RequestActor actor, int? maKhieuNai, CancellationToken ct) =>
        await db.HoanTien.AsNoTracking().Where(x => maKhieuNai == null || x.MaKhieuNai == maKhieuNai)
            .OrderByDescending(x => x.MaHoanTien).Take(100)
            .Select(x => new
            {
                x.MaHoanTien, x.MaGiaoDich, x.MaChiTietDonHang, x.MaKhieuNai, x.MaYeuCauHoan, x.MaGiaoDichHoanDoiTac, x.LyDo, x.TrangThai,
                x.SoLuongHoan, x.SoTienHoan, x.NgayYeuCau, x.NgayHoanTien, x.MaNhanVienTao, x.MaNhanVienXacNhan, x.ChungTuUrl, x.YeuCauNganHang, x.HinhThucHoan,
                // Only whether details exist: the details themselves are read through the audited bank-info endpoint.
                coThongTinNganHang = x.MaKhieuNai != null && db.ThongTinNganHangHoanTien.Any(b => b.MaKhieuNai == x.MaKhieuNai),
            }).ToListAsync(ct);

    public async Task<HoanTien> Create(RequestActor actor, RefundRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var payment = await db.GiaoDichThanhToan.SingleOrDefaultAsync(x => x.MaGiaoDich == r.MaGiaoDich, ct) ?? throw new ApiException(404, "Transaction not found.");
        Guard.Require(payment.TrangThai is "PAID" or "PARTIALLY_REFUNDED", "Refund requires a settled transaction.", 409);
        var reserved = await db.HoanTien.Where(x => x.MaGiaoDich == r.MaGiaoDich && FeedbackRules.RefundReserved.Contains(x.TrangThai)).SumAsync(x => (decimal?)x.SoTienHoan, ct) ?? 0;
        Guard.Require(r.SoTienHoan <= payment.SoTien - reserved, "Refund exceeds remaining paid amount.", 409);
        var line = await (from d in db.ChiTietDonHang join o in db.DonHang on d.MaDonHang equals o.MaDonHang where d.MaChiTietDonHang == r.MaChiTietDonHang && o.MaNhomDonHang == payment.MaNhomDonHang select d).SingleOrDefaultAsync(ct);
        Guard.Require(line != null && r.SoLuongHoan <= line.SoLuong, "Refund item/quantity does not match transaction.");
        var previous = await db.HoanTien.Where(x => x.MaChiTietDonHang == r.MaChiTietDonHang && FeedbackRules.RefundReserved.Contains(x.TrangThai)).ToListAsync(ct);
        // The ceiling is what the buyer actually paid for those units, i.e. list price minus the vouchers that
        // were allocated to this line (whoever funded them). Refunding list price would hand back money the
        // buyer never paid, and the difference would come out of the seller or the platform.
        var refundedQuantity = previous.Sum(x => x.SoLuongHoan ?? 0);
        var lineNet = line!.DonGia * line.SoLuong - line.GiamGiaNguoiBan - line.GiamGiaSan;
        var unitsNet = line.DonGia * r.SoLuongHoan
            - PromotionAllocator.ShareOfUnits(line.GiamGiaNguoiBan, line.SoLuong, refundedQuantity, r.SoLuongHoan)
            - PromotionAllocator.ShareOfUnits(line.GiamGiaSan, line.SoLuong, refundedQuantity, r.SoLuongHoan);
        Guard.Require(refundedQuantity + r.SoLuongHoan <= line.SoLuong && previous.Sum(x => x.SoTienHoan) + r.SoTienHoan <= lineNet && r.SoTienHoan <= unitsNet, "Refund exceeds purchased item quantity/value.", 409);
        // Only RESOLVING: ACCEPTED is still inside the seller's appeal window, and nothing may be paid out before the result is final.
        Guard.Require(await db.KhieuNai.AnyAsync(x => x.MaKhieuNai == r.MaKhieuNai && x.MaChiTietDonHang == r.MaChiTietDonHang && x.TrangThai == "RESOLVING"
            && (x.PhuongAnXuLy == "PARTIAL_REFUND" || x.PhuongAnXuLy == "FULL_REFUND"), ct), "Chỉ tạo yêu cầu hoàn tiền cho khiếu nại đang giải quyết bằng phương án hoàn tiền.", 409);
        // A refund for a complaint goes to the buyer's StillGood wallet: nothing to wait for, staff confirm and the system credits it.
        var refund = new HoanTien { MaGiaoDich = r.MaGiaoDich, MaChiTietDonHang = r.MaChiTietDonHang, MaKhieuNai = r.MaKhieuNai, MaYeuCauHoan = Guid.NewGuid().ToString(), LyDo = r.LyDo, SoTienHoan = r.SoTienHoan, SoLuongHoan = r.SoLuongHoan,
            TrangThai = "PENDING", HinhThucHoan = "WALLET", YeuCauNganHang = false, MaNhanVienTao = actor.Id };
        db.HoanTien.Add(refund);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await NotifyBuyer(refund, ct);
        return refund;
    }

    public async Task Status(RequestActor actor, long id, RefundStatusRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var refund = await db.HoanTien.SingleOrDefaultAsync(x => x.MaHoanTien == id, ct) ?? throw new ApiException(404, "Refund not found.");
        var toWallet = refund.HinhThucHoan == "WALLET";
        Guard.Require((toWallet ? NextToWallet : Next).TryGetValue(refund.TrangThai, out var allowed) && allowed.Contains(r.TrangThai), "Invalid refund transition.", 409);
        // Nobody starts or confirms a transfer without the buyer's bank details; the old flow (no bank step) is left as it was.
        if (refund.YeuCauNganHang && r.TrangThai is "PROCESSING" or "SUCCEEDED")
            Guard.Require(await db.ThongTinNganHangHoanTien.AnyAsync(x => x.MaKhieuNai == refund.MaKhieuNai, ct), "Người mua chưa cung cấp thông tin ngân hàng nên chưa thể chuyển khoản.", 409);
        if (r.TrangThai == "SUCCEEDED")
        {
            // A bank refund is a transfer made outside the system, so the person confirming must leave proof of it.
            // A wallet refund needs none: the system itself credits the wallet below, in this same transaction.
            var reference = toWallet ? $"WALLET-{refund.MaHoanTien}" : r.MaThamChieu?.Trim();
            var proof = toWallet ? null : FeedbackRules.HttpsUrl(r.ChungTuUrl);
            Guard.Require(toWallet || !string.IsNullOrEmpty(reference) || proof != null, "Nhập mã giao dịch hoàn tiền hoặc đính kèm ảnh chứng từ chuyển tiền trước khi xác nhận đã hoàn tiền.");
            // Four eyes: whoever created the request cannot also confirm it while another staff member exists.
            if (refund.MaNhanVienTao == actor.Id)
                Guard.Require(!await db.NhanVien.AnyAsync(x => x.MaNhanVien != actor.Id && x.TrangThai == "ACTIVE", ct),
                    "Người tạo yêu cầu hoàn tiền không được tự xác nhận. Hãy nhờ quản trị viên khác xác nhận.", 403);
            refund.MaGiaoDichHoanDoiTac = reference;
            refund.ChungTuUrl = proof;
            refund.MaNhanVienXacNhan = actor.Id;
        }
        refund.TrangThai = r.TrangThai;
        // Who started, confirmed or dropped a transfer, and when, goes into the complaint's history. No account data is written there.
        if (refund.MaKhieuNai is int historyId)
        {
            var current = await db.KhieuNai.Where(x => x.MaKhieuNai == historyId).Select(x => x.TrangThai).SingleAsync(ct);
            var what = r.TrangThai switch
            {
                "PROCESSING" => "Quản trị viên bắt đầu chuyển khoản hoàn tiền.",
                "SUCCEEDED" when toWallet => "Sàn đã hoàn tiền vào Ví StillGood của người mua.",
                "SUCCEEDED" => "Quản trị viên xác nhận đã chuyển khoản hoàn tiền" + (string.IsNullOrWhiteSpace(r.MaThamChieu) ? "" : $" (mã tham chiếu {r.MaThamChieu.Trim()})") + ".",
                "FAILED" when toWallet => "Quản trị viên đánh dấu hoàn tiền vào ví thất bại.",
                "FAILED" => "Quản trị viên đánh dấu chuyển khoản hoàn tiền thất bại.",
                _ => "Quản trị viên hủy yêu cầu hoàn tiền.",
            };
            db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = historyId, TrangThaiCu = current, TrangThaiMoi = current, NguoiThucHienLoai = "STAFF", NguoiThucHienId = actor.Id, GhiChu = what });
        }
        if (r.TrangThai == "SUCCEEDED")
        {
            refund.NgayHoanTien = DateTime.UtcNow;
            var payment = await db.GiaoDichThanhToan.SingleAsync(x => x.MaGiaoDich == refund.MaGiaoDich, ct);
            var succeeded = (await db.HoanTien.Where(x => x.MaGiaoDich == refund.MaGiaoDich && x.TrangThai == "SUCCEEDED").SumAsync(x => (decimal?)x.SoTienHoan, ct) ?? 0) + refund.SoTienHoan;
            payment.TrangThai = succeeded >= payment.SoTien ? "REFUNDED" : "PARTIALLY_REFUNDED";
            // The buyer's money first (exactly once per refund, see BuyerWalletService), then the seller-side reversal.
            if (toWallet)
                await buyerWallet.CreditRefund(refund, ct);
            await wallet.DebitRefund(refund, ct);
            await violations.RecordFromRefund(refund, ct);
            // A tier-1 refund request ends when the money is fully back with the buyer: no admin step is left to take.
            if (refund.MaKhieuNai is int complaintId)
            {
                var complaint = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == complaintId, ct);
                if (complaint is { Tang: 1, TrangThai: "RESOLVING", PhuongAnXuLy: "FULL_REFUND" })
                {
                    var value = await db.ChiTietDonHang.Where(x => x.MaChiTietDonHang == complaint.MaChiTietDonHang).Select(x => x.DonGia * x.SoLuong - x.GiamGiaNguoiBan - x.GiamGiaSan).SingleAsync(ct);
                    var refundedBefore = await db.HoanTien.Where(x => x.MaChiTietDonHang == complaint.MaChiTietDonHang && x.TrangThai == "SUCCEEDED" && x.MaHoanTien != refund.MaHoanTien).SumAsync(x => (decimal?)x.SoTienHoan, ct) ?? 0;
                    var inFlight = await db.HoanTien.AnyAsync(x => x.MaKhieuNai == complaintId && x.MaHoanTien != refund.MaHoanTien && FeedbackRules.RefundInFlight.Contains(x.TrangThai), ct);
                    if (!inFlight && refundedBefore + refund.SoTienHoan >= value)
                        ComplaintService.CompleteTier1(db, complaint, DateTime.UtcNow, "SYSTEM", null, "Đã hoàn đủ tiền cho người mua.");
                }
            }
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await NotifyBuyer(refund, ct);
    }

    private async Task NotifyBuyer(HoanTien refund, CancellationToken ct)
    {
        var target = await (from line in db.ChiTietDonHang.AsNoTracking()
            join order in db.DonHang.AsNoTracking() on line.MaDonHang equals order.MaDonHang
            where line.MaChiTietDonHang == refund.MaChiTietDonHang
            select new { order.MaNguoiMua, order.MaDonHang }).SingleAsync(ct);
        var note = refund.TrangThai == "SUCCEEDED"
            ? refund.HinhThucHoan == "WALLET" ? "Tiền đã được cộng vào Ví StillGood của bạn." : "Khoản tiền đã được chuyển vào tài khoản ngân hàng của bạn."
            : "Vào chi tiết đơn hàng hoặc khiếu nại để theo dõi quá trình xử lý.";
        notifications.SendNotification(NotificationRouting.Buyer, target.MaNguoiMua,
            refund.TrangThai == "SUCCEEDED" && refund.MaKhieuNai != null ? NotificationEvents.KhieuNaiDaHoanTien : NotificationEvents.HoanTienCapNhat,
            new { maHoanTien = refund.MaHoanTien, maKhieuNai = refund.MaKhieuNai, maDonHang = target.MaDonHang,
                trangThai = refund.TrangThai, soTien = refund.SoTienHoan, ghiChu = note });
    }

}

