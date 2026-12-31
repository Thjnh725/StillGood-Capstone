using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Models;

namespace StillGood.Api.V2.Services.Implementations;

internal static class ProductSoldCount
{
    /// <summary>Fills SoldCount (completed orders only) for a page of products with a single query.</summary>
    public static async Task<List<SanPham>> WithSoldCount(this V2DbContext db, List<SanPham> products, CancellationToken ct)
    {
        if (products.Count == 0)
            return products;
        var ids = products.Select(p => p.MaSanPham).ToArray();
        var sold = await (from line in db.ChiTietDonHang
            join order in db.DonHang on line.MaDonHang equals order.MaDonHang
            join lot in db.LoSanPham on line.MaLo equals lot.MaLo
            where ids.Contains(lot.MaSanPham) && order.TrangThaiDonHang == "COMPLETED"
            group line by lot.MaSanPham into g
            select new { Id = g.Key, Qty = g.Sum(x => x.SoLuong) }).AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Qty, ct);
        foreach (var p in products)
            p.SoldCount = sold.GetValueOrDefault(p.MaSanPham);
        return products;
    }
}
