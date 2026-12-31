using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Middleware;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;
using System.Data.Common;
using System.Text.Json;

internal static class CatalogOptimizationTests
{
    public static async Task Run(bool sql)
    {
        var checks = 0;
        void Check(bool ok, string name) { if (!ok) throw new Exception(name); checks++; Console.WriteLine("PASS " + name); }
        static DefaultHttpContext Context(string query = "", string method = "GET", string path = "/api/products")
        {
            var c = new DefaultHttpContext(); c.Request.Path = path; c.Request.Method = method;
            c.Request.QueryString = new QueryString(query); c.Response.Body = new MemoryStream(); return c;
        }
        static async Task Reply(HttpContext c, DateTimeOffset until, int status = 200)
        {
            c.Response.StatusCode = status;
            c.Response.ContentType = "application/json";
            await c.Response.WriteAsync(JsonSerializer.Serialize(new { items = new[] { new { bestLot = new { availableUntil = until } } } }));
        }
        using var cache = new PublicCatalogCache();
        var count = 0;
        var middleware = new PublicCatalogCacheMiddleware(async c => { count++; await Reply(c, DateTimeOffset.UtcNow.AddMinutes(1)); });
        var first = Context("?page=1"); await middleware.InvokeAsync(first, cache);
        var second = Context("?page=1"); await middleware.InvokeAsync(second, cache);
        Check(count == 1 && ((MemoryStream)first.Response.Body).ToArray().SequenceEqual(((MemoryStream)second.Response.Body).ToArray()), "anonymous list cache reuses immutable response bytes");
        await middleware.InvokeAsync(Context("?page=2"), cache);
        Check(count == 2, "pagination varies cache key");
        var authenticated = Context("?page=1"); authenticated.Request.Headers.Authorization = "Bearer fixture";
        await middleware.InvokeAsync(authenticated, cache);
        await middleware.InvokeAsync(authenticated, cache);
        Check(count == 4, "authorization requests bypass public cache");
        await middleware.InvokeAsync(Context(method: "POST", path: "/api/lots"), cache);
        await middleware.InvokeAsync(Context("?page=1"), cache);
        Check(count == 6, "API mutation invalidates list snapshots");
        var pastCalls = 0;
        var expired = new PublicCatalogCacheMiddleware(async c => { pastCalls++; await Reply(c, DateTimeOffset.UtcNow.AddSeconds(-1)); });
        await expired.InvokeAsync(Context("?past=1"), cache); await expired.InvokeAsync(Context("?past=1"), cache);
        Check(pastCalls == 2, "expiry or rescue boundary prevents caching expired snapshot");
        var failedCalls = 0;
        var failed = new PublicCatalogCacheMiddleware(async c => { failedCalls++; await Reply(c, DateTimeOffset.UtcNow.AddMinutes(1), 500); });
        await failed.InvokeAsync(Context("?failure=1"), cache); await failed.InvokeAsync(Context("?failure=1"), cache);
        Check(failedCalls == 2, "errors never enter cache");
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var concurrentCalls = 0;
        var coalesced = new PublicCatalogCacheMiddleware(async c => { concurrentCalls++; started.TrySetResult(); await release.Task; await Reply(c, DateTimeOffset.UtcNow.AddMinutes(1)); });
        var a = coalesced.InvokeAsync(Context("?parallel=1"), cache);
        await started.Task;
        var b = coalesced.InvokeAsync(Context("?parallel=1"), cache);
        release.SetResult(); await Task.WhenAll(a, b);
        Check(concurrentCalls == 1, "concurrent same-key misses coalesce into one load");
        var privateCalls = 0;
        var privateMiddleware = new PublicCatalogCacheMiddleware(async c => { privateCalls++; await Reply(c, DateTimeOffset.UtcNow.AddMinutes(1)); });
        await privateMiddleware.InvokeAsync(Context(path: "/api/products/2834"), cache);
        await privateMiddleware.InvokeAsync(Context(path: "/api/products/2834"), cache);
        Check(privateCalls == 2, "detail endpoint never uses list cache");
        var raceStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var raceRelease = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var raceCalls = 0;
        var racing = new PublicCatalogCacheMiddleware(async c =>
        { raceCalls++; raceStarted.TrySetResult(); await raceRelease.Task; await Reply(c, DateTimeOffset.UtcNow.AddMinutes(1)); });
        var pending = racing.InvokeAsync(Context("?race=1"), cache);
        await raceStarted.Task;
        await middleware.InvokeAsync(Context(method: "PATCH", path: "/api/lots/1"), cache);
        raceRelease.SetResult(); await pending;
        await racing.InvokeAsync(Context("?race=1"), cache);
        Check(raceCalls == 2, "response loaded across mutation cannot refill fresh generation");

        if (sql)
        {
            var counter = new Counter();
            await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>()
                .UseSqlServer("Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True")
                .AddInterceptors(counter).Options);
            var service = new ProductService(db, null!);
            var page = JsonSerializer.SerializeToElement(await service.Get(new RequestActor(0, "Buyer"), null, null, 1, 20, CancellationToken.None));
            Check(counter.Reads == 5, "20-product list uses five SELECTs independent of product count");
            var items = page.GetProperty("items");
            Check(items.GetArrayLength() > 0, "local read-only fixture contains products");
            foreach (var item in items.EnumerateArray())
            {
                var best = item.GetProperty("BestLot");
                Check(best.ValueKind == JsonValueKind.Object && best.GetProperty("MaLo").GetInt32() > 0
                    && best.GetProperty("SoLuongTon").GetInt32() > 0, "summary contains real sellable lot identity and stock");
                Check(best.GetProperty("Price").GetDecimal() == item.GetProperty("GiaHienTai").GetDecimal()
                    && best.GetProperty("Discount").GetDecimal() == item.GetProperty("PhanTramGiamGia").GetDecimal(), "summary matches backend batch price");
                Check(best.GetProperty("AvailableUntil").GetDateTimeOffset() <= best.GetProperty("HanSuDung").GetDateTimeOffset(), "sale boundary never exceeds physical expiry");
            }
            Check(!db.ChangeTracker.HasChanges(), "SQL verification writes no business data");
            var sample = items.EnumerateArray().First();
            counter.Reads = 0;
            var detail = JsonSerializer.SerializeToElement(await service.Detail(new RequestActor(0, "Buyer"), sample.GetProperty("MaSanPham").GetInt32(), CancellationToken.None));
            Check(counter.Reads == 3, "detail combines product/category/sold count in one SELECT, three total");
            Check(detail.GetProperty("soldCount").GetInt32() == sample.GetProperty("SoldCount").GetInt32(), "list and detail agree on completed sales");
        }
        Console.WriteLine($"Catalog optimization: {checks} checks passed.");
    }
    private sealed class Counter : DbCommandInterceptor
    {
        public int Reads;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        { Reads++; return ValueTask.FromResult(result); }
    }
}
