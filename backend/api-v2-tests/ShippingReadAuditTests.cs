using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Orders;
using StillGood.Api.V2.DTOs.Shipping;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class ShippingReadAuditTests
{
    public static async Task Run()
    {
        var reads = new ReadOnlyCounter();
        await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer(Environment.GetEnvironmentVariable("QUERY_AUDIT_CONNECTION")
                ?? "Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True")
            .AddInterceptors(reads, new RejectWrites()).Options);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["Fulfillment:Mode"] = "ENFORCE", ["Shipping:Standard:Enabled"] = "true", ["Shipping:Express:Enabled"] = "true"
        }).Build();
        var service = new ShippingService(db, config, null!, null!);
        var carts = await db.GioHang.Where(c => db.ChiTietGioHang.Any(i => i.MaGioHang == c.MaGioHang))
            .OrderByDescending(c => db.ChiTietGioHang.Count(i => i.MaGioHang == c.MaGioHang)).Take(3).AsNoTracking().ToListAsync();
        if (carts.Count == 0) throw new Exception("Audit needs at least one existing non-empty cart");
        foreach (var cart in carts)
        {
            var lines = await (from item in db.ChiTietGioHang.AsNoTracking()
                join lot in db.LoSanPham on item.MaLo equals lot.MaLo
                join product in db.SanPham on lot.MaSanPham equals product.MaSanPham
                where item.MaGioHang == cart.MaGioHang
                orderby item.MaChiTietGioHang
                select new { item.MaLo, item.SoLuong, Lot = lot, Product = product }).Take(100).ToListAsync();
            var address = await db.DiaChiNguoiMua.Where(a => a.MaNguoiMua == cart.MaNguoiMua && a.TrangThai == "ACTIVE")
                .OrderBy(a => a.MaDiaChi).Select(a => (int?)a.MaDiaChi).FirstOrDefaultAsync();
            foreach (var subset in new[] { lines.Take(1).ToList(), lines })
            {
                var request = new ShippingEvaluationRequest(subset.Select(x => new CheckoutItemChoice(x.MaLo, x.SoLuong)).ToList(),
                    subset.Select(x => x.Product.MaCuaHang).Distinct().Select(id => new CheckoutStoreChoice(id, "DELIVERY", address, "STANDARD")).ToList());
                reads.Count = 0;
                var result = await service.Evaluate(new RequestActor(cart.MaNguoiMua, "Buyer"), request, default);
                var count = reads.Count;
                if (count > 8) throw new Exception($"Expected at most 8 shared reads; got {count}");
                if (result.Options.Count != request.Stores.Count * 3) throw new Exception("Delivery alternatives were lost");
                var availability = new AvailabilityService(db);
                foreach (var line in subset)
                {
                    string? expected = null;
                    try { await availability.CheckSellable(line.Lot, line.Product, line.SoLuong, result.EvaluatedAt, default); }
                    catch (ApiException error) { expected = error.Message; }
                    foreach (var option in result.Options.Where(o => o.MaCuaHang == line.Product.MaCuaHang))
                    {
                        var actual = option.Reasons.SingleOrDefault(r => r.Code == "LOT_UNAVAILABLE" && r.MaLoList.Contains(line.MaLo));
                        if (actual?.Message != expected) throw new Exception("Batched eligibility differs from the independent sellability check");
                    }
                }
                Console.WriteLine($"PASS shipping: {subset.Count} lots, {request.Stores.Count} stores, {count} reads; eligibility matches existing checks");
            }
            var foreignAddress = await db.DiaChiNguoiMua.Where(a => a.MaNguoiMua != cart.MaNguoiMua && a.TrangThai == "ACTIVE")
                .Select(a => (int?)a.MaDiaChi).FirstOrDefaultAsync();
            if (foreignAddress.HasValue)
            {
                var line = lines[0];
                var request = new ShippingEvaluationRequest([new(line.MaLo, line.SoLuong)],
                    [new(line.Product.MaCuaHang, "DELIVERY", foreignAddress, "STANDARD")]);
                var result = await service.Evaluate(new RequestActor(cart.MaNguoiMua, "Buyer"), request, default);
                if (result.Options.Where(o => o.Method != "STORE_PICKUP").Any(o =>
                    !o.Reasons.Any(r => r.Code == "ADDRESS_REQUIRED") || o.CanSelect))
                    throw new Exception("Batched address loading accepted another buyer's address");
                Console.WriteLine("PASS batched address loading rejects another buyer's address");
            }
        }
        if (db.ChangeTracker.HasChanges()) throw new Exception("Read audit changed entities");
    }

    private sealed class ReadOnlyCounter : DbCommandInterceptor
    {
        public int Count;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData data,
            InterceptionResult<DbDataReader> result, CancellationToken ct = default)
        {
            if (!command.CommandText.TrimStart().StartsWith("SELECT", StringComparison.OrdinalIgnoreCase))
                throw new Exception("Read-only audit rejected non-SELECT SQL");
            Count++;
            return ValueTask.FromResult(result);
        }
    }
    private sealed class RejectWrites : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data, InterceptionResult<int> result,
            CancellationToken ct = default) => throw new Exception("Read-only audit cannot save changes");
    }
}
