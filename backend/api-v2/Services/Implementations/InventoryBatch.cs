using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

// Entities remain tracked in the caller's transaction, including unsaved changes from earlier orders.
public static class InventoryBatch
{
    public static async Task<Dictionary<int, LoSanPham>> LoadTrackedLots(V2DbContext db, IEnumerable<int> ids, CancellationToken ct)
    {
        Guard.Require(db.Database.CurrentTransaction != null, "A transaction is required.", 500);
        var keys = ids.Distinct().Order().ToArray();
        if (keys.Length == 0) return [];
        var rows = await db.LoSanPham.TagWith("InventoryBatch.LoadTrackedLots").Where(x => keys.Contains(x.MaLo)).OrderBy(x => x.MaLo).ToDictionaryAsync(x => x.MaLo, ct);
        if (rows.Count != keys.Length) throw new InvalidOperationException("A referenced lot was not found.");
        return rows;
    }
}
