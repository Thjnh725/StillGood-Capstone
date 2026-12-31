using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain;
namespace StillGood.Api.V2.Services.Implementations;

// Gathers the facts about an order from the database and hands them to ComplaintPolicy. Used both when a request is filed
// and when the order page shows the countdown, so the two can never disagree.
internal static class ClaimEvaluator
{
    // The moment the buyer received the goods: the recorded pickup or delivery time, else when the order was marked
    // completed. Null (no usable record) means no countdown can be given and nothing can be filed.
    public static async Task<DateTime?> ReceivedAt(V2DbContext db, int maDonHang, CancellationToken ct)
    {
        var order = await db.DonHang.AsNoTracking().Where(o => o.MaDonHang == maDonHang)
            .Select(o => new { o.LoaiNhanHang, o.UpdatedAt, o.TrangThaiDonHang }).SingleOrDefaultAsync(ct);
        if (order == null || order.TrangThaiDonHang != "COMPLETED")
            return null;
        DateTime? actual = order.LoaiNhanHang == "STORE_PICKUP"
            ? await db.DonTuDenCuaHang.AsNoTracking().Where(x => x.MaDonHang == maDonHang).Select(x => x.ThoiGianNhanThucTe).FirstOrDefaultAsync(ct)
            : await db.DonGiaoTanNoi.AsNoTracking().Where(x => x.MaDonHang == maDonHang).Select(x => x.ThoiGianGiaoThucTe).FirstOrDefaultAsync(ct);
        return actual ?? order.UpdatedAt;
    }

    // One verdict per product line of the order.
    public static async Task<Dictionary<int, ComplaintPolicy.View>> ForOrder(V2DbContext db, int maDonHang, DateTime now, CancellationToken ct)
    {
        var completed = await db.DonHang.AsNoTracking().AnyAsync(o => o.MaDonHang == maDonHang && o.TrangThaiDonHang == "COMPLETED", ct);
        var received = completed ? await ReceivedAt(db, maDonHang, ct) : null;
        var lines = await (from line in db.ChiTietDonHang.AsNoTracking()
                           join lot in db.LoSanPham.AsNoTracking() on line.MaLo equals lot.MaLo
                           where line.MaDonHang == maDonHang
                           select new { line.MaChiTietDonHang, lot.HanSuDung }).ToListAsync(ct);
        var ids = lines.Select(l => l.MaChiTietDonHang).ToList();
        var filed = await db.KhieuNai.AsNoTracking().Where(k => ids.Contains(k.MaChiTietDonHang))
            .Select(k => new { k.MaChiTietDonHang, k.MaKhieuNai, k.TrangThai, k.LyDoDong, k.PhuongAnXuLy, k.DoiHangNhanLuc, k.DoiHangXacMinhLuc, k.DoiHangHanSuDung, k.MaKhieuNaiGoc })
            .ToListAsync(ct);
        return lines.ToDictionary(l => l.MaChiTietDonHang, l => ComplaintPolicy.Resolve(completed, received, l.HanSuDung,
            filed.Where(k => k.MaChiTietDonHang == l.MaChiTietDonHang).OrderBy(k => k.MaKhieuNai)
                .Select(k => new ComplaintPolicy.Earlier(k.MaKhieuNai, k.TrangThai, k.LyDoDong, k.PhuongAnXuLy, k.DoiHangNhanLuc ?? k.DoiHangXacMinhLuc, k.DoiHangHanSuDung, k.MaKhieuNaiGoc)).ToList(),
            now));
    }
}
