using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class BuyerWalletService(V2DbContext db) : IBuyerWalletService
{
    private const int PageSize = 20;

    public async Task<object> Get(RequestActor actor, int page, CancellationToken ct)
    {
        // The id comes from the token: there is no way to ask for somebody else's wallet.
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua có Ví StillGood.", 403);
        page = Math.Max(1, page);
        var balance = await db.ViNguoiMua.AsNoTracking().Where(x => x.MaNguoiMua == actor.Id).Select(x => (decimal?)x.SoDu).SingleOrDefaultAsync(ct) ?? 0;
        var query = db.SoCaiViNguoiMua.AsNoTracking().Where(x => x.MaNguoiMua == actor.Id);
        var summary = await query.GroupBy(x => 1).Select(g => new
        {
            Total = g.Count(), Received = g.Sum(x => x.SoTien > 0 ? x.SoTien : 0m),
            Spent = -g.Sum(x => x.SoTien < 0 ? x.SoTien : 0m)
        }).SingleOrDefaultAsync(ct);
        var rows = await query.OrderByDescending(x => x.MaButToan).Skip((page - 1) * PageSize).Take(PageSize)
            .Select(x => new { x.MaButToan, x.LoaiBut, x.SoTien, x.SoDuSau, x.MaDonHang, x.MaNhomDonHang, x.MaKhieuNai, x.GhiChu, x.ThoiGian }).ToListAsync(ct);
        return new { soDu = balance, tongNhan = summary?.Received ?? 0m, tongDaDung = summary?.Spent ?? 0m, tongGiaoDich = summary?.Total ?? 0, kichThuocTrang = PageSize, trang = page, coTrangSau = page * PageSize < (summary?.Total ?? 0), giaoDich = rows };
    }

    public async Task<decimal> Balance(int buyerId, CancellationToken ct) =>
        await db.ViNguoiMua.AsNoTracking().Where(x => x.MaNguoiMua == buyerId).Select(x => (decimal?)x.SoDu).SingleOrDefaultAsync(ct) ?? 0;

    // The wallet row, created on first use and read with an update lock. Every change to a balance goes through here, so two
    // requests for the same buyer run one after the other and each sees the other's result. The caller owns the transaction.
    private async Task<ViNguoiMua> Locked(int buyerId, CancellationToken ct)
    {
        Guard.Require(db.Database.CurrentTransaction != null, "A transaction is required.", 500);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO dbo.ViNguoiMua (MaNguoiMua, SoDu, CapNhatLuc) SELECT {buyerId}, 0, SYSUTCDATETIME() WHERE NOT EXISTS (SELECT 1 FROM dbo.ViNguoiMua WITH (UPDLOCK, HOLDLOCK) WHERE MaNguoiMua = {buyerId})", ct);
        var wallet = (await db.ViNguoiMua.FromSqlInterpolated($"SELECT * FROM dbo.ViNguoiMua WITH (UPDLOCK, ROWLOCK) WHERE MaNguoiMua = {buyerId}").ToListAsync(ct)).Single();
        // A tracked copy is not refreshed by the query above; the lock guarantees nobody else changes the row now, so read it again.
        await db.Entry(wallet).ReloadAsync(ct);
        return wallet;
    }

    public async Task<SoCaiViNguoiMua> Debit(int buyerId, decimal amount, Guid maNhomDonHang, int? maDonHang, string note, CancellationToken ct)
    {
        Guard.Require(amount > 0 && decimal.Round(amount, 2) == amount, "Số tiền thanh toán bằng ví không hợp lệ.", 400);
        var wallet = await Locked(buyerId, ct);
        if (db.SoCaiViNguoiMua.Local.Any(x => x.MaNhomDonHang == maNhomDonHang && x.LoaiBut == SoCaiViNguoiMua.ThanhToanDonHang)
            || await db.SoCaiViNguoiMua.AnyAsync(x => x.MaNhomDonHang == maNhomDonHang && x.LoaiBut == SoCaiViNguoiMua.ThanhToanDonHang, ct))
            throw new ApiException(409, "Đơn thanh toán này đã được trừ tiền từ ví.", "WALLET_ALREADY_PAID");
        if (wallet.SoDu < amount)
            throw new ApiException(409, $"Số dư Ví StillGood không đủ để thanh toán (còn {wallet.SoDu:N0}đ, cần {amount:N0}đ). Hãy chọn phương thức thanh toán khác.", "WALLET_INSUFFICIENT");
        wallet.SoDu -= amount;
        wallet.CapNhatLuc = DateTime.UtcNow;
        var entry = new SoCaiViNguoiMua
        {
            MaNguoiMua = buyerId, LoaiBut = SoCaiViNguoiMua.ThanhToanDonHang, SoTien = -amount, SoDuSau = wallet.SoDu,
            MaNhomDonHang = maNhomDonHang, MaDonHang = maDonHang, GhiChu = note,
        };
        db.SoCaiViNguoiMua.Add(entry);
        return entry;
    }

    public async Task<SoCaiViNguoiMua?> CreditRefund(HoanTien refund, CancellationToken ct)
    {
        Guard.Require(refund.HinhThucHoan == "WALLET", "Khoản hoàn này không hoàn vào ví.", 409);
        // Whose wallet: the buyer who paid the transaction being refunded.
        var buyerId = await (from p in db.GiaoDichThanhToan.AsNoTracking()
                             join g in db.NhomDonHang.AsNoTracking() on p.MaNhomDonHang equals g.MaNhomDonHang
                             where p.MaGiaoDich == refund.MaGiaoDich
                             select (int?)g.MaNguoiMua).SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Không tìm thấy giao dịch thanh toán của khoản hoàn.");
        var wallet = await Locked(buyerId, ct);
        // Exactly once per refund, even if the success is replayed.
        if (db.SoCaiViNguoiMua.Local.Any(x => x.MaHoanTien == refund.MaHoanTien && x.LoaiBut == SoCaiViNguoiMua.HoanTienKhieuNai)
            || await db.SoCaiViNguoiMua.AnyAsync(x => x.MaHoanTien == refund.MaHoanTien && x.LoaiBut == SoCaiViNguoiMua.HoanTienKhieuNai, ct))
            return null;
        Guard.Require(refund.SoTienHoan > 0, "Số tiền hoàn không hợp lệ.", 409);
        int? maDonHang = refund.MaChiTietDonHang is int line
            ? await db.ChiTietDonHang.AsNoTracking().Where(x => x.MaChiTietDonHang == line).Select(x => (int?)x.MaDonHang).SingleOrDefaultAsync(ct)
            : null;
        wallet.SoDu += refund.SoTienHoan;
        wallet.CapNhatLuc = DateTime.UtcNow;
        var entry = new SoCaiViNguoiMua
        {
            MaNguoiMua = buyerId, LoaiBut = SoCaiViNguoiMua.HoanTienKhieuNai, SoTien = refund.SoTienHoan, SoDuSau = wallet.SoDu,
            MaHoanTien = refund.MaHoanTien, MaKhieuNai = refund.MaKhieuNai, MaDonHang = maDonHang,
            GhiChu = refund.MaKhieuNai is int c ? $"Hoàn tiền khiếu nại #{c}" + (maDonHang is int o ? $" · đơn #{o}" : "") : "Hoàn tiền từ StillGood",
        };
        db.SoCaiViNguoiMua.Add(entry);
        return entry;
    }
}
