using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Models;

namespace StillGood.Api.V2.Services.Implementations;

internal static class ProductCategoryNames
{
    /// <summary>Fills TenDanhMuc for a page of products with a single query. GET /api/categories
    /// only returns platform-wide categories to buyers (store-scoped ones would clutter the nav
    /// filter), so the client can't reliably resolve a product's own category name from that list
    /// alone — it was silently falling back to "Khác" for store-specific categories.</summary>
    public static async Task<List<SanPham>> WithCategoryNames(this V2DbContext db, List<SanPham> products, CancellationToken ct)
    {
        if (products.Count == 0)
            return products;
        var categoryIds = products.Select(p => p.MaDanhMuc).Distinct().ToArray();
        var names = await db.DanhMuc.Where(c => categoryIds.Contains(c.MaDanhMuc)).AsNoTracking()
            .ToDictionaryAsync(c => c.MaDanhMuc, c => c.TenDanhMuc, ct);
        foreach (var p in products)
            p.TenDanhMuc = names.GetValueOrDefault(p.MaDanhMuc);
        return products;
    }
}
