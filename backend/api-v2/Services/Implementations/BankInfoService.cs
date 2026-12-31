using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class BankInfoService(V2DbContext db, IBankInfoProtector protector) : IBankInfoService
{
    [GeneratedRegex(@"^\d{6,20}$")]
    private static partial Regex AccountNumber();

    [GeneratedRegex(@"^[\p{L}][\p{L}\s.'\-]{1,99}$")]
    private static partial Regex PersonName();

    private static string Collapse(string value) => Regex.Replace(value.Trim(), @"\s+", " ");

    public async Task Save(RequestActor actor, int complaintId, BankInfoRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được cung cấp thông tin ngân hàng.", 403);
        var bank = Collapse(r.TenNganHang);
        var account = Regex.Replace(r.SoTaiKhoan, @"[\s\-]", "");
        var holder = Collapse(r.TenChuTaiKhoan);
        Guard.Require(bank.Length is >= 2 and <= 100, "Nhập tên ngân hàng.");
        Guard.Require(AccountNumber().IsMatch(account), "Số tài khoản chỉ gồm chữ số, từ 6 đến 20 chữ số.");
        Guard.Require(PersonName().IsMatch(holder), "Nhập tên chủ tài khoản (chữ cái, từ 2 ký tự).");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var c = await db.KhieuNai.SingleOrDefaultAsync(x => x.MaKhieuNai == complaintId && x.MaNguoiMua == actor.Id, ct) ?? throw new ApiException(404, "Không tìm thấy khiếu nại.");
        // Only once the refund is agreed (the seller agreed, or an admin accepted) and until the money is on its way.
        Guard.Require(c.PhuongAnXuLy == "FULL_REFUND" && c.TrangThai is "ACCEPTED" or "RESOLVING", "Chỉ nhập thông tin ngân hàng khi yêu cầu hoàn tiền đã được chấp nhận.", 409);
        // Refunds now go to the StillGood wallet; bank details are only collected for a refund opened under the older bank-transfer flow.
        Guard.Require(await db.HoanTien.AnyAsync(x => x.MaKhieuNai == complaintId && x.HinhThucHoan == "BANK" && x.YeuCauNganHang, ct),
            "Khoản hoàn tiền của khiếu nại này được cộng vào Ví StillGood nên không cần nhập thông tin ngân hàng.", 409);
        Guard.Require(!await db.HoanTien.AnyAsync(x => x.MaKhieuNai == complaintId && (x.TrangThai == "PROCESSING" || x.TrangThai == "SUCCEEDED"), ct),
            "Khoản hoàn tiền đang được chuyển hoặc đã chuyển nên không thể đổi thông tin ngân hàng.", 409);
        var now = DateTime.UtcNow;
        var row = await db.ThongTinNganHangHoanTien.SingleOrDefaultAsync(x => x.MaKhieuNai == complaintId, ct);
        if (row == null)
        {
            row = new ThongTinNganHangHoanTien { MaKhieuNai = complaintId, MaNguoiMua = actor.Id, NgayTao = now };
            db.ThongTinNganHangHoanTien.Add(row);
        }
        row.TenNganHang = bank;
        row.SoTaiKhoanMaHoa = protector.Protect(account);
        row.SoTaiKhoanCuoi = account[^4..];
        row.TenChuTaiKhoan = holder;
        row.NgayCapNhat = now;
        // The refund the system opened can now be paid. Nothing about the account goes into the history.
        foreach (var waiting in await db.HoanTien.Where(x => x.MaKhieuNai == complaintId && x.TrangThai == "AWAITING_BANK_INFO").ToListAsync(ct))
            waiting.TrangThai = "PENDING";
        db.LichSuKhieuNai.Add(new LichSuKhieuNai { MaKhieuNai = complaintId, TrangThaiCu = c.TrangThai, TrangThaiMoi = c.TrangThai, NguoiThucHienLoai = "BUYER", NguoiThucHienId = actor.Id, GhiChu = "Người mua đã cung cấp thông tin ngân hàng để nhận hoàn tiền." });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<object> Masked(RequestActor actor, int complaintId, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được xem thông tin ngân hàng của mình.", 403);
        var row = await (from b in db.ThongTinNganHangHoanTien.AsNoTracking()
                         where b.MaKhieuNai == complaintId && b.MaNguoiMua == actor.Id
                         select new { b.TenNganHang, b.SoTaiKhoanCuoi, b.TenChuTaiKhoan, b.NgayCapNhat }).SingleOrDefaultAsync(ct);
        // BANK only for a refund opened before wallets existed; everything else is refunded into the StillGood wallet.
        var hinhThuc = await db.HoanTien.AnyAsync(x => x.MaKhieuNai == complaintId && x.HinhThucHoan == "BANK" && x.YeuCauNganHang, ct) ? "BANK" : "WALLET";
        if (row == null)
            return new { daCo = false, hinhThuc };
        return new { daCo = true, hinhThuc, row.TenNganHang, soTaiKhoan = "****" + row.SoTaiKhoanCuoi, row.TenChuTaiKhoan, row.NgayCapNhat };
    }

    public async Task<object> Reveal(RequestActor actor, int complaintId, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền xem thông tin ngân hàng.", 403);
        var row = await db.ThongTinNganHangHoanTien.AsNoTracking().SingleOrDefaultAsync(x => x.MaKhieuNai == complaintId, ct)
            ?? throw new ApiException(404, "Người mua chưa cung cấp thông tin ngân hàng.");
        db.NhatKyTruyCapNganHang.Add(new NhatKyTruyCapNganHang { MaKhieuNai = complaintId, MaNhanVien = actor.Id, HanhDong = "XEM" });
        await db.SaveChangesAsync(ct);
        var amount = await db.HoanTien.Where(x => x.MaKhieuNai == complaintId && x.TrangThai != "FAILED" && x.TrangThai != "CANCELLED").SumAsync(x => (decimal?)x.SoTienHoan, ct) ?? 0;
        return new { row.TenNganHang, soTaiKhoan = protector.Unprotect(row.SoTaiKhoanMaHoa), row.TenChuTaiKhoan, row.NgayCapNhat, soTienDuyet = amount };
    }
}
