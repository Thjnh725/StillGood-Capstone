using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain.Pricing;
using StillGood.Api.V2.Models;

namespace StillGood.Api.V2.Services.Implementations;

internal static class ProductLotPricing
{
    /// <summary>
    /// Fills GiaHienTai, PhanTramGiamGia, and HanSuDungGanNhat for a page of products with a single batched query.
    /// Only evaluates lots that are sellable at the given time (ACTIVE, not expired, stock > 0, within rescue cutoff).
    /// Uses the exact Pricing.Calculate formula to ensure 100% mathematical consistency with product detail.
    /// </summary>
    public static async Task<List<SanPham>> WithLotPricing(this V2DbContext db, List<SanPham> products, DateTime now, CancellationToken ct, ExpiryFilter? expiryFilter = null)
    {
        if (products.Count == 0)
            return products;

        var productIds = products.Select(p => p.MaSanPham).Distinct().ToArray();

        // 1 single indexed batch query for active sellable lots of all products on the current page
        var lotsQuery = db.LoSanPham.AsNoTracking()
            .Where(l => productIds.Contains(l.MaSanPham)
                        && l.TrangThai == "ACTIVE"
                        && l.HanSuDung > now
                        && l.NgayNhap <= now
                        && l.SoLuongTon > 0
                        && (!l.LaGiaiCuuTrongNgay || l.ThoiGianGiaiCuuKetThuc > now));
        var lots = await (expiryFilter?.Apply(lotsQuery, now) ?? lotsQuery).ToListAsync(ct);

        var lotsByProduct = lots.GroupBy(l => l.MaSanPham).ToDictionary(g => g.Key, g => g.ToList());

        foreach (var p in products)
        {
            if (lotsByProduct.TryGetValue(p.MaSanPham, out var productLots) && productLots.Count > 0)
            {
                var calculated = productLots
                    .Select(l => new { Lot = l, Price = Pricing.Calculate(p, l, now) })
                    .ToList();

                // Find lowest current selling price (and in case of tie, earliest expiry date)
                var best = calculated
                    .OrderBy(x => x.Price.GiaBan)
                    .ThenBy(x => x.Lot.HanSuDung)
                    .ThenBy(x => x.Lot.MaLo)
                    .First();

                var nearestExpiry = productLots.Min(l => l.HanSuDung);

                p.GiaHienTai = best.Price.GiaBan;
                p.PhanTramGiamGia = best.Price.PhanTramGiam;
                p.HanSuDungGanNhat = nearestExpiry;
                p.BestLot = new CatalogLotSummary(best.Lot.MaLo, DateTime.SpecifyKind(best.Lot.HanSuDung, DateTimeKind.Utc),
                    best.Lot.SoLuongTon, best.Price.GiaBan, best.Price.PhanTramGiam,
                    DateTime.SpecifyKind(best.Lot.LaGiaiCuuTrongNgay && best.Lot.ThoiGianGiaiCuuKetThuc < best.Lot.HanSuDung
                        ? best.Lot.ThoiGianGiaiCuuKetThuc!.Value : best.Lot.HanSuDung, DateTimeKind.Utc),
                    best.Lot.LoaiHanSuDung, best.Lot.NgayHanSuDungTrenNhan, best.Lot.MaChinhSachHanSuDung);
            }
            else
            {
                p.GiaHienTai = null;
                p.PhanTramGiamGia = 0;
                p.HanSuDungGanNhat = null;
                p.BestLot = null;
            }
        }

        return products;
    }
}

