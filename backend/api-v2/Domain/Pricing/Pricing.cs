namespace StillGood.Api.V2.Domain.Pricing;

public static class Pricing
{
    public static LotPrice Calculate(SanPham product, LoSanPham lot, DateTime now)
    {
        decimal discount = lot.PhanTramGiamThuCong ?? lot.PhanTramGiamToiThieu;
        if (lot.TuDongDieuChinhGia)
        {
            var span = (lot.HanSuDung - lot.NgayNhap.Date).TotalSeconds;
            var ratio = span <= 0 ? 1m : Math.Clamp((decimal)((now - lot.NgayNhap.Date).TotalSeconds / span), 0m, 1m);
            discount = lot.PhanTramGiamToiThieu + (lot.PhanTramGiamToiDa - lot.PhanTramGiamToiThieu) * ratio;
        }
        // VND has no subunit — round to whole đồng, not cents, so every auto-discounted
        // price is a valid MoMo amount (MoMo rejects non-integer VND).
        var price = !lot.TuDongDieuChinhGia && lot.GiaBanThuCong.HasValue ? lot.GiaBanThuCong.Value : decimal.Round(product.GiaGoc * (1 - discount / 100), 0, MidpointRounding.AwayFromZero);
        var actual = product.GiaGoc == 0 ? 0 : decimal.Round((1 - price / product.GiaGoc) * 100, 2);
        return new(product.GiaGoc, price, actual);
    }
    public static bool Sellable(LoSanPham lot, DateTime now) => lot.TrangThai == "ACTIVE" && lot.HanSuDung > now && lot.NgayNhap.Date <= now.Date && lot.SoLuongTon > 0
        && (!lot.LaGiaiCuuTrongNgay || lot.ThoiGianGiaiCuuKetThuc > now);
}

