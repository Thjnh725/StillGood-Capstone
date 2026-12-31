using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class SellerOrderListTests
{
    public static async Task Run()
    {
        await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer(Environment.GetEnvironmentVariable("QUERY_AUDIT_CONNECTION")
                ?? "Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True").Options);
        var store = await db.CuaHang.AsNoTracking().OrderByDescending(s => db.DonHang.Count(o => o.MaCuaHang == s.MaCuaHang)).FirstAsync();
        var actor = new RequestActor(store.MaNguoiBan, "Seller");
        var service = new SellerQueries(db);
        static void Check(bool ok, string message) { if (!ok) throw new Exception(message); Console.WriteLine("PASS " + message); }
        async Task<JsonElement> List(string status = "all", string receive = "ALL", string? search = null, int page = 1) =>
            JsonSerializer.SerializeToElement(await service.Orders(actor, store.MaCuaHang, status, receive, search, page, 10, default));
        var baseline = await db.DonHang.AsNoTracking().Where(o => o.MaCuaHang == store.MaCuaHang).OrderByDescending(o => o.MaDonHang).ToListAsync();
        Check(baseline.Count > 20, "fixture contains more than one legacy 20-order page");
        var result = await List();
        var counts = result.GetProperty("counts");
        Check(counts.GetProperty("all").GetInt32() == baseline.Count, "all tab counts every store order, not only the first 20");
        Check(counts.GetProperty("pending").GetInt32() == baseline.Count(o => o.TrangThaiDonHang is "PENDING_CONFIRMATION" or "PENDING_PAYMENT"), "pending tab matches global pending count");
        Check(counts.EnumerateObject().Where(p => p.Name != "all").Sum(p => p.Value.GetInt32()) == baseline.Count, "status tabs partition orders without counting returns twice");
        var firstIds = result.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("MaDonHang").GetInt32()).ToArray();
        Check(firstIds.SequenceEqual(baseline.Take(10).Select(x => x.MaDonHang)), "first page keeps newest-first ordering and size");
        var later = await List(page: 3);
        Check(later.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("MaDonHang").GetInt32()).SequenceEqual(baseline.Skip(20).Take(10).Select(x => x.MaDonHang)), "page three exposes orders beyond the former 20-order limit");
        foreach (var status in new[] { "pending", "active", "done", "cancelled", "returned" }) {
            var filtered = await List(status);
            Check(filtered.GetProperty("total").GetInt32() == counts.GetProperty(status).GetInt32(), status + " list total matches tab count");
        }
        var delivery = await List(receive: "DELIVERY");
        Check(delivery.GetProperty("counts").GetProperty("all").GetInt32() == baseline.Count(o => o.LoaiNhanHang == "DELIVERY"), "receiving filter applies before counting tabs");
        var oldId = baseline.Last().MaDonHang;
        var searched = await List(search: oldId.ToString());
        Check(searched.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("MaDonHang").GetInt32() == oldId), "search finds older orders outside the first 20");
        var empty = await List(search: "no-order-fixture-619-absent");
        Check(empty.GetProperty("total").GetInt32() == 0 && empty.GetProperty("items").GetArrayLength() == 0, "empty filter returns zero count and no items");
        try {
            await service.Orders(new RequestActor(-1, "Seller"), store.MaCuaHang, "all", "ALL", null, 1, 10, default);
            throw new Exception("Other seller accessed store orders");
        } catch (ApiException e) when (e.Status == 404) { Console.WriteLine("PASS store ownership enforced"); }
        Check(!db.ChangeTracker.HasChanges(), "list audit changes no entities");
    }
}
