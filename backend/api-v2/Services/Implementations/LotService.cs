using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class LotService(V2DbContext db, IOwnershipService ownership) : ILotService
{

    public async Task<LoSanPham> CreateLot(int sellerId, LotRequest r, CancellationToken ct)
    {
        var p = await ownership.OwnedProduct(r.MaSanPham, sellerId, ct);
        await ownership.OwnedStore(p.MaCuaHang, sellerId, ct, true);
        var expiry = StillGood.Api.V2.Domain.ExpiryValue.Resolve(p.MaSanPham, r.HanSuDung, r.LoaiHanSuDung, r.NgayHanSuDungTrenNhan, r.HanSuDungThoiDiem);
        var now = DateTime.UtcNow;
        Require(expiry.CutoffUtc > now, "Không thể nhập lô đã hết hạn. Vui lòng chọn hạn sử dụng sau thời điểm hiện tại.");
        Require(r.NgayNhap.Date <= now.Date, "Ngày nhập lô không được ở tương lai.");
        Require(expiry.CutoffUtc > r.NgayNhap.Date, "Hạn sử dụng phải sau ngày nhập lô.");
        Require(r.NgaySanXuat == null || r.NgaySanXuat.Value.Date <= r.NgayNhap.Date, "Ngày sản xuất không được sau ngày nhập lô.");
        Require(r.PhanTramGiamToiThieu <= r.PhanTramGiamToiDa, "Minimum discount exceeds maximum.");
        Require(r.GiaBan == null || r.GiaBan <= p.GiaGoc, "Sale price exceeds base price.");
        Require(r.GiaBan == null || r.GiaBan == Math.Truncate(r.GiaBan.Value), "Giá bán phải là số nguyên, không chấp nhận số thập phân.");
        var lot = new LoSanPham
        {
            MaSanPham = r.MaSanPham,
            MaLoCuaNguoiBan = r.MaLoCuaNguoiBan,
            DonViTinh = r.DonViTinh,
            ViTriKho = string.IsNullOrWhiteSpace(r.ViTriKho) ? null : r.ViTriKho.Trim(),
            NgayNhap = r.NgayNhap.Date,
            NgaySanXuat = r.NgaySanXuat?.Date,
            HanSuDung = expiry.CutoffUtc,
            LoaiHanSuDung = expiry.Kind,
            NgayHanSuDungTrenNhan = expiry.LabelDate,
            MaChinhSachHanSuDung = expiry.PolicyCode,
            SoLuongNhap = r.SoLuongNhap,
            SoLuongTon = r.SoLuongNhap,
            PhanTramGiamToiThieu = r.PhanTramGiamToiThieu,
            PhanTramGiamToiDa = r.PhanTramGiamToiDa,
            TuDongDieuChinhGia = r.GiaBan == null,
            GiaBanThuCong = r.GiaBan,
            TrangThai = "ACTIVE",
            MucDoCanHan = "NORMAL"
        };
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.LoSanPham.Add(lot);
        await db.SaveChangesAsync(ct);
        var price = Pricing.Calculate(p, lot, DateTime.UtcNow);
        AddPriceHistory(lot, price, r.GiaBan == null ? "AUTO" : "MANUAL_PRICE", "SELLER", sellerId, "Initial lot price");
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return lot;
    }

    private void AddPriceHistory(LoSanPham lot, LotPrice price, string type, string actor, int? id, string? reason) => db.LichSuGia.Add(new LichSuGia
    {
        MaLo = lot.MaLo,
        GiaGoc = price.GiaGoc,
        DonGiaSauGiam = price.GiaBan,
        PhanTramGiam = price.PhanTramGiam,
        LoaiThayDoi = type,
        NguoiThucHienLoai = actor,
        NguoiThucHienId = id,
        LyDo = reason,
        ThoiDiemBatDau = DateTime.UtcNow
    });

    public async Task<LotPrice> SetPrice(int lotId, int sellerId, PriceRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var lot = await db.LoSanPham.SingleOrDefaultAsync(x => x.MaLo == lotId, ct) ?? throw new ApiException(404, "Lot not found.");
        var p = await ownership.OwnedProduct(lot.MaSanPham, sellerId, ct);
        Require(lot.HanSuDung > DateTime.UtcNow && lot.TrangThai == "ACTIVE", "Lot cannot be repriced.", 409);
        Require(r.TuDong ? r.PhanTramGiam == null && r.GiaBan == null : r.PhanTramGiam.HasValue ^ r.GiaBan.HasValue, "Select auto, percentage or price (one mode only).");
        Require(r.PhanTramGiam == null || (r.PhanTramGiam >= 0 && r.PhanTramGiam <= 100 && r.PhanTramGiam == Math.Truncate(r.PhanTramGiam.Value)), "Phần trăm giảm phải là số nguyên từ 0 đến 100.");
        Require(r.GiaBan == null || r.GiaBan <= p.GiaGoc, "Sale price exceeds base price.");
        Require(r.GiaBan == null || r.GiaBan == Math.Truncate(r.GiaBan.Value), "Giá bán phải là số nguyên, không chấp nhận số thập phân.");
        var now = DateTime.UtcNow;
        var histories = await db.LichSuGia.Where(x => x.MaLo == lotId && x.ThoiDiemKetThuc == null).ToListAsync(ct);
        Require(histories.All(x => x.ThoiDiemBatDau < now.AddSeconds(-1)), "Wait a second before repricing again.", 409);
        foreach (var history in histories)
            history.ThoiDiemKetThuc = now;
        lot.TuDongDieuChinhGia = r.TuDong;
        lot.GiaBanThuCong = r.GiaBan;
        lot.PhanTramGiamThuCong = r.PhanTramGiam;
        lot.UpdatedAt = now;
        var price = Pricing.Calculate(p, lot, now);
        AddPriceHistory(lot, price, r.TuDong ? "RESTORE_AUTO" : r.GiaBan.HasValue ? "MANUAL_PRICE" : "MANUAL_PERCENT", "SELLER", sellerId, r.LyDo);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return price;
    }

    public async Task<object> Get(RequestActor actor, int productId, CancellationToken ct)
    {
        var p = await ownership.OwnedProduct(productId, actor.Id, ct);
        var lots = await db.LoSanPham
            .Where(x => x.MaSanPham == p.MaSanPham)
            .AsNoTracking()
            .OrderBy(x => x.HanSuDung)
            .ToListAsync(ct);
        var now = DateTime.UtcNow;
        return lots.Select(lot => new
        {
            lot.MaLo,
            lot.MaSanPham,
            lot.MaLoCuaNguoiBan,
            lot.DonViTinh,
            lot.ViTriKho,
            lot.NgayNhap,
            lot.NgaySanXuat,
            lot.HanSuDung,
            lot.LoaiHanSuDung,
            lot.NgayHanSuDungTrenNhan,
            lot.MaChinhSachHanSuDung,
            NgayHetHanNghiepVu = StillGood.Api.V2.Domain.ExpiryValue.BusinessDate(lot),
            lot.SoLuongNhap,
            lot.SoLuongTon,
            lot.PhanTramGiamToiThieu,
            lot.PhanTramGiamToiDa,
            lot.TuDongDieuChinhGia,
            lot.GiaBanThuCong,
            lot.PhanTramGiamThuCong,
            lot.TrangThai,
            lot.MucDoCanHan,
            Price = Pricing.Calculate(p, lot, now)
        });
    }


    public async Task<object> History(RequestActor actor, int id, CancellationToken ct)
    {
        var lot = await db.LoSanPham.FindAsync([id], ct) ?? throw new ApiException(404, "Lot not found.");
        await ownership.OwnedProduct(lot.MaSanPham, actor.Id, ct);
        return await db.LichSuGia.Where(x => x.MaLo == id).OrderByDescending(x => x.MaLichSuGia).AsNoTracking().Take(200).ToListAsync(ct);
    }

    // Read-only locator for bookmarks and notifications, including inactive products.
    public async Task<object> Location(RequestActor actor, int id, CancellationToken ct)
    {
        var lot = await db.LoSanPham.AsNoTracking().SingleOrDefaultAsync(x => x.MaLo == id, ct)
            ?? throw new ApiException(404, "Lot not found.");
        var product = await ownership.OwnedProduct(lot.MaSanPham, actor.Id, ct);
        return new { lot.MaLo, lot.MaSanPham, product.MaCuaHang };
    }


    public async Task Status(RequestActor actor, int id, StatusRequest r, CancellationToken ct)
    {
        Guard.Require(r.TrangThai is "ACTIVE" or "PAUSED", "Use ACTIVE or PAUSED.");
        var lot = await db.LoSanPham.FindAsync([id], ct) ?? throw new ApiException(404, "Lot not found.");
        await ownership.OwnedProduct(lot.MaSanPham, actor.Id, ct);
        Guard.Require(lot.HanSuDung > DateTime.UtcNow && lot.TrangThai is "ACTIVE" or "PAUSED", "Cannot activate expired/disposed/sold-out lot.", 409);
        Guard.Require(r.TrangThai != "ACTIVE" || lot.SoLuongTon > 0, "Cannot activate sold-out lot.", 409);
        lot.TrangThai = r.TrangThai;
        lot.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return;
    }


}

