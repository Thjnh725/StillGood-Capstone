using System.Reflection;
using System.Text.Json;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;

internal static class ProductVerificationTests
{
    public static void Run()
    {
        var now = DateTime.UtcNow;
        var product = new SanPham { MaSanPham = 7, MaCuaHang = 3, TenSanPham = "Sữa tươi", GiaGoc = 100000 };
        var store = new CuaHang { MaCuaHang = 3, TenCuaHang = "Shop", DiaChi = "TP.HCM", ViDo = 10, KinhDo = 106 };
        var snapshot = typeof(ProductService).GetMethod("VerificationSnapshot", BindingFlags.Static | BindingFlags.NonPublic)!;
        LoSanPham Lot(int id, decimal discount) => new() { MaLo = id, MaSanPham = 7, SoLuongTon = 3,
            TrangThai = "ACTIVE", NgayNhap = now.AddDays(-1), HanSuDung = now.AddDays(3), PhanTramGiamThuCong = discount };
        var first = Lot(1, 10);
        var cheapest = Lot(2, 40);
        var expired = Lot(3, 90); expired.HanSuDung = now;
        var empty = Lot(4, 90); empty.SoLuongTon = 0;
        var inactive = Lot(5, 90); inactive.TrangThai = "INACTIVE";
        var rescue = Lot(6, 90); rescue.LaGiaiCuuTrongNgay = true; rescue.ThoiGianGiaiCuuKetThuc = now;
        var foreign = Lot(7, 90); foreign.MaSanPham = 8;
        var data = JsonSerializer.SerializeToElement(snapshot.Invoke(null, [product, store, new[] { first, cheapest, expired, empty, inactive, rescue, foreign }, now]));
        if (data.GetProperty("id").GetString() != "product-7" || data.GetProperty("price").GetDecimal() != 60000
            || data.GetProperty("storeId").GetString() != "3" || data.GetProperty("lots").GetArrayLength() != 2
            || data.GetProperty("lots")[0].GetProperty("id").GetInt32() != 2
            || data.GetProperty("lots")[0].GetProperty("discount_percent").GetDecimal() != 40
            || data.GetProperty("lots")[0].GetProperty("stock").GetInt32() != 3)
            throw new Exception("AI batch contract must use authoritative sellable lot data, cheapest first");
        if (snapshot.Invoke(null, [product, store, new[] { expired, empty, inactive, rescue, foreign }, now]) != null)
            throw new Exception("Unavailable products must not be recommended");
        Console.WriteLine("PASS legacy AI verification contract: live price, discount, stock, store and expired/unavailable exclusion");
    }
}
