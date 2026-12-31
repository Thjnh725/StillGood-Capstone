using Microsoft.EntityFrameworkCore;
using System.Globalization;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ProductService
{
    public async Task<object> BatchVerify(string[] productIds, CancellationToken ct)
    {
        Require(productIds.Length <= 100, "Chỉ kiểm tra tối đa 100 sản phẩm mỗi lần.");
        var ids = productIds.Select(value => value?.Trim() ?? "")
            .Select(value => value.StartsWith("product-", StringComparison.Ordinal) ? value[8..] : value)
            .Select(value => int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : 0)
            .Where(id => id > 0).Distinct().ToArray();
        var now = DateTime.UtcNow;
        if (ids.Length == 0) return new { verified = Array.Empty<object>(), rejected = Array.Empty<string>(), totalRequested = 0, totalVerified = 0 };
        // Reuse the same visibility policy as the public catalog. Never query seller-only inventory.
        var products = await PublicProducts.AsNoTracking().Where(p => ids.Contains(p.MaSanPham)).ToListAsync(ct);
        var visibleIds = products.Select(p => p.MaSanPham).ToArray();
        var lots = await db.LoSanPham.AsNoTracking().Where(l => visibleIds.Contains(l.MaSanPham)
            && l.TrangThai == "ACTIVE" && l.SoLuongTon > 0 && l.NgayNhap <= now && l.HanSuDung > now
            && (!l.LaGiaiCuuTrongNgay || l.ThoiGianGiaiCuuKetThuc > now)).ToListAsync(ct);
        var storeIds = products.Select(p => p.MaCuaHang).Distinct().ToArray();
        var stores = await db.CuaHang.AsNoTracking().Where(s => storeIds.Contains(s.MaCuaHang)).ToDictionaryAsync(s => s.MaCuaHang, ct);
        var byProduct = lots.ToLookup(l => l.MaSanPham);
        var verified = new List<object>();
        var verifiedIds = new HashSet<int>();
        foreach (var product in products)
        {
            var result = VerificationSnapshot(product, stores[product.MaCuaHang], byProduct[product.MaSanPham], now);
            if (result == null) continue;
            verified.Add(result);
            verifiedIds.Add(product.MaSanPham);
        }
        return new { verified, rejected = ids.Where(id => !verifiedIds.Contains(id)).Select(id => $"product-{id}").ToArray(),
            totalRequested = ids.Length, totalVerified = verified.Count };
    }

    private static object? VerificationSnapshot(SanPham product, CuaHang store, IEnumerable<LoSanPham> source, DateTime now)
    {
        var lots = source.Where(l => l.MaSanPham == product.MaSanPham && Pricing.Sellable(l, now))
            .Select(l => {
                var price = Pricing.Calculate(product, l, now);
                return new { id = l.MaLo, price = price.GiaBan, originalPrice = product.GiaGoc,
                    discountPercentage = price.PhanTramGiam, discount_percent = price.PhanTramGiam,
                    stock = l.SoLuongTon, expiry = DateTime.SpecifyKind(l.HanSuDung, DateTimeKind.Utc),
                    rescue_ends_at = l.LaGiaiCuuTrongNgay ? l.ThoiGianGiaiCuuKetThuc : null };
            }).OrderBy(l => l.price).ThenBy(l => l.expiry).ThenBy(l => l.id).ToArray();
        if (lots.Length == 0) return null;
        return new { id = $"product-{product.MaSanPham}", name = product.TenSanPham,
            content = string.Join("\n", new[] { product.TenSanPham, product.MoTa, product.ThuongHieu }.Where(s => !string.IsNullOrWhiteSpace(s))),
            storeId = store.MaCuaHang.ToString(CultureInfo.InvariantCulture), storeName = store.TenCuaHang,
            storeAddress = store.DiaChi, storeLatitude = store.ViDo, storeLongitude = store.KinhDo,
            price = lots[0].price, lots, checkedAt = DateTime.SpecifyKind(now, DateTimeKind.Utc) };
    }
}
