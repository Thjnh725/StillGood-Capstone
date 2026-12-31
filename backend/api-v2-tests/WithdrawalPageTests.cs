using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class WithdrawalPageTests
{
    public static async Task Run()
    {
        await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer("Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True").Options);
        var store = await db.CuaHang.AsNoTracking().FirstAsync();
        var before = await db.RutTien.CountAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        // Query-only fixtures live inside this transaction and are always rolled back.
        var statuses = new[] { "CHO_DUYET", "DA_CHI", "TU_CHOI" };
        db.RutTien.AddRange(Enumerable.Range(0, 25).Select(i => new RutTien {
            MaCuaHang = store.MaCuaHang, SoTien = 200000 + i, TaiKhoanNganHang = "LOCAL-ROLLBACK-ONLY",
            TrangThai = statuses[i % 3]
        }));
        await db.SaveChangesAsync();
        var service = new WalletService(db, null!);
        var actor = new RequestActor(0, "Admin");
        static void Check(bool ok, string message) { if (!ok) throw new Exception(message); Console.WriteLine("PASS " + message); }
        async Task<JsonElement> Read(string status, int page = 1) =>
            JsonSerializer.SerializeToElement(await service.AdminWithdrawalsPage(actor, status, page, 10, default));
        var all = await Read("ALL");
        Check(all.GetProperty("total").GetInt32() == before + 25, "all withdrawal count spans all pages");
        Check(all.GetProperty("items").GetArrayLength() == 10, "withdrawal list returns only one page");
        var counts = all.GetProperty("counts");
        Check(statuses.Sum(s => counts.TryGetProperty(s, out var n) ? n.GetInt32() : 0) == before + 25, "status counts partition all withdrawals");
        var second = await Read("ALL", 2);
        var firstIds = all.GetProperty("items").EnumerateArray().Select(r => r.GetProperty("w").GetProperty("MaRutTien").GetInt32()).ToArray();
        var secondIds = second.GetProperty("items").EnumerateArray().Select(r => r.GetProperty("w").GetProperty("MaRutTien").GetInt32()).ToArray();
        Check(firstIds.Intersect(secondIds).Count() == 0 && firstIds.Min() > secondIds.Max(), "withdrawal pages do not overlap and keep newest-first order");
        foreach (var status in statuses) {
            var result = await Read(status);
            Check(result.GetProperty("total").GetInt32() == counts.GetProperty(status).GetInt32()
                && result.GetProperty("items").EnumerateArray().All(r => r.GetProperty("w").GetProperty("TrangThai").GetString() == status), "filter and count agree for " + status);
        }
        var last = await Read("ALL", 9999);
        Check(last.GetProperty("page").GetInt32() == (int)Math.Ceiling((before + 25) / 10d), "out-of-range pages are clamped after data changes");
        try {
            await service.AdminWithdrawalsPage(new RequestActor(1, "Seller"), "ALL", 1, 10, default);
            throw new Exception("Seller accessed admin withdrawals");
        } catch (ApiException e) when (e.Status == 403) { Console.WriteLine("PASS seller denied admin withdrawal list"); }
        await tx.RollbackAsync();
        Check(await db.RutTien.CountAsync() == before, "withdrawal fixtures rolled back without changing balances or existing requests");
    }
}
