using System.Data.Common;
using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

namespace StillGood.Api.V2.Tests;

public static class QueryPerformanceAudit
{
    public sealed class BenchmarkInterceptor : DbCommandInterceptor
    {
        public int QueryCount;
        public long LogicalReads;

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData data, InterceptionResult<DbDataReader> result, CancellationToken ct = default)
        {
            QueryCount++;
            return ValueTask.FromResult(result);
        }
    }

    public static async Task Run(bool printDetails = true)
    {
        var connStr = "Server=localhost;Database=StillGoodLocal;Integrated Security=True;Encrypt=False;TrustServerCertificate=True;Connect Timeout=5";
        var interceptor = new BenchmarkInterceptor();
        var options = new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer(connStr)
            .AddInterceptors(interceptor)
            .Options;

        await using var db = new V2DbContext(options);
        var conn = (SqlConnection)db.Database.GetDbConnection();
        await conn.OpenAsync();
        conn.FireInfoMessageEventOnUserErrors = true;
        conn.InfoMessage += (s, e) =>
        {
            foreach (Match m in Regex.Matches(e.Message, @"logical reads\s+(\d+)", RegexOptions.IgnoreCase))
            {
                if (long.TryParse(m.Groups[1].Value, out var reads))
                    interceptor.LogicalReads += reads;
            }
        };

        using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = "SET STATISTICS IO ON;";
            await cmd.ExecuteNonQueryAsync();
        }

        var ownership = new OwnershipService(db);
        var storeService = new StoreService(db, ownership);
        var sellerQueries = new SellerQueries(db);

        int[] testStores = [1, 32];
        var from = new DateOnly(2026, 1, 1);
        var to = new DateOnly(2026, 12, 31);

        Console.WriteLine("==========================================================");
        Console.WriteLine("STARTING COMPREHENSIVE MULTI-RUN BENCHMARK (p50, p95, READS)");
        Console.WriteLine("==========================================================");

        var baselineData = new Dictionary<string, object>();

        foreach (var storeId in testStores)
        {
            var store = await db.CuaHang.AsNoTracking().FirstOrDefaultAsync(s => s.MaCuaHang == storeId);
            if (store == null) continue;
            var actor = new RequestActor(store.MaNguoiBan, "SELLER");

            Console.WriteLine($"\n==========================================================");
            Console.WriteLine($"STORE {storeId}: {store.TenCuaHang} (Seller {store.MaNguoiBan})");
            Console.WriteLine($"==========================================================");

            // Benchmark helper
            async Task<(double p50, double p95, double avg, int queries, long reads, object sampleResult)> Benchmark(
                string name, Func<Task<object>> action)
            {
                // 2 warmups
                await action();
                await action();

                const int iterations = 15;
                var times = new List<double>(iterations);
                interceptor.QueryCount = 0;
                interceptor.LogicalReads = 0;

                object? lastResult = null;
                for (int i = 0; i < iterations; i++)
                {
                    var sw = Stopwatch.StartNew();
                    lastResult = await action();
                    sw.Stop();
                    times.Add(sw.Elapsed.TotalMilliseconds);
                }

                times.Sort();
                var p50 = times[iterations / 2];
                var p95 = times[(int)Math.Ceiling(iterations * 0.95) - 1];
                var avg = times.Average();
                var queriesPerRun = (int)Math.Round((double)interceptor.QueryCount / iterations);
                var readsPerRun = (long)Math.Round((double)interceptor.LogicalReads / iterations);

                Console.WriteLine($"[{name}]");
                Console.WriteLine($"   Median (p50): {p50:F1} ms | p95: {p95:F1} ms | Avg: {avg:F1} ms");
                Console.WriteLine($"   SQL Queries: {queriesPerRun} | Logical Reads / run: {readsPerRun:N0}");

                return (p50, p95, avg, queriesPerRun, readsPerRun, lastResult!);
            }

            // 1. DashboardAnalytics.Read
            var b1 = await Benchmark("DashboardAnalytics.Read", async () =>
                await DashboardAnalytics.Read(db, storeId, from, to, "month", default));
            baselineData[$"store_{storeId}_analytics"] = b1.sampleResult;

            // 2. StoreService.Dashboard
            var b2 = await Benchmark("StoreService.Dashboard", async () =>
                await storeService.Dashboard(actor, storeId, default));
            baselineData[$"store_{storeId}_dashboard"] = b2.sampleResult;

            // 3. StoreService.ProductStats
            var b3 = await Benchmark("StoreService.ProductStats", async () =>
                await storeService.ProductStats(actor, storeId, DateTime.UtcNow.AddMonths(-6), DateTime.UtcNow, default));
            baselineData[$"store_{storeId}_productStats"] = b3.sampleResult;

            // 4. SellerRevenue.Total
            var b4 = await Benchmark("SellerRevenue.Total", async () =>
                (object)await SellerRevenue.Total(db, storeId, default));
            baselineData[$"store_{storeId}_revenueTotal"] = b4.sampleResult;

            // 5. SellerQueries.RecentOrders
            var b5 = await Benchmark("SellerQueries.RecentOrders", async () =>
                await sellerQueries.RecentOrders(actor, storeId, 1, default));
            baselineData[$"store_{storeId}_recentOrders"] = b5.sampleResult;
        }

        var baselineFilePath = Path.Combine(AppContext.BaseDirectory, "baseline.json");
        if (File.Exists(baselineFilePath))
        {
            Console.WriteLine("\n==========================================================");
            Console.WriteLine("CROSS-VALIDATION AGAINST BASELINE (DATA CORRECTNESS CHECK)");
            Console.WriteLine("==========================================================");
            var baselineJson = await File.ReadAllTextAsync(baselineFilePath);
            using var baselineDoc = JsonDocument.Parse(baselineJson);
            var root = baselineDoc.RootElement;

            foreach (var storeId in testStores)
            {
                Console.WriteLine($"\n--- Verifying Store {storeId} ---");

                // Check 1: Revenue Total
                if (root.TryGetProperty($"store_{storeId}_revenueTotal", out var baseRev))
                {
                    var actualRev = (decimal)baselineData[$"store_{storeId}_revenueTotal"];
                    var expectedRev = baseRev.GetDecimal();
                    Check(actualRev == expectedRev, $"Store {storeId} SellerRevenue.Total: {actualRev:N0} đ == {expectedRev:N0} đ");
                }

                // Check 2: Dashboard metrics
                if (root.TryGetProperty($"store_{storeId}_dashboard", out var baseDash))
                {
                    var actualDashJson = JsonSerializer.Serialize(baselineData[$"store_{storeId}_dashboard"]);
                    using var actualDashDoc = JsonDocument.Parse(actualDashJson);
                    var actualDash = actualDashDoc.RootElement;

                    Check(actualDash.GetProperty("orders").GetInt32() == baseDash.GetProperty("orders").GetInt32(), $"Store {storeId} Dashboard: orders");
                    Check(actualDash.GetProperty("pending").GetInt32() == baseDash.GetProperty("pending").GetInt32(), $"Store {storeId} Dashboard: pending");
                    Check(actualDash.GetProperty("completedRevenue").GetDecimal() == baseDash.GetProperty("completedRevenue").GetDecimal(), $"Store {storeId} Dashboard: completedRevenue");
                    Check(actualDash.GetProperty("expiredUnits").GetInt32() == baseDash.GetProperty("expiredUnits").GetInt32(), $"Store {storeId} Dashboard: expiredUnits");
                    Check(actualDash.GetProperty("nearExpiryUnits").GetInt32() == baseDash.GetProperty("nearExpiryUnits").GetInt32(), $"Store {storeId} Dashboard: nearExpiryUnits");
                    Check(actualDash.GetProperty("expiringUnits").GetInt32() == baseDash.GetProperty("expiringUnits").GetInt32(), $"Store {storeId} Dashboard: expiringUnits");
                    var bExp = baseDash.GetProperty("expiryBuckets");
                    var aExp = actualDash.GetProperty("expiryBuckets");
                    Check(aExp.GetProperty("expired").GetInt32() == bExp.GetProperty("expired").GetInt32(), $"Store {storeId} expiryBuckets: expired");
                    Check(aExp.GetProperty("within3").GetInt32() == bExp.GetProperty("within3").GetInt32(), $"Store {storeId} expiryBuckets: within3");
                    Check(aExp.GetProperty("within7").GetInt32() == bExp.GetProperty("within7").GetInt32(), $"Store {storeId} expiryBuckets: within7");
                    Check(aExp.GetProperty("normal").GetInt32() == bExp.GetProperty("normal").GetInt32(), $"Store {storeId} expiryBuckets: normal");
                    Check(aExp.GetProperty("total").GetInt32() == bExp.GetProperty("total").GetInt32(), $"Store {storeId} expiryBuckets: total");
                }

                // Check 3: ProductStats
                if (root.TryGetProperty($"store_{storeId}_productStats", out var baseStats))
                {
                    var actualStatsJson = JsonSerializer.Serialize(baselineData[$"store_{storeId}_productStats"]);
                    using var actualStatsDoc = JsonDocument.Parse(actualStatsJson);
                    var actualStats = actualStatsDoc.RootElement;

                    var bTq = baseStats.GetProperty("tongQuan");
                    var aTq = actualStats.GetProperty("tongQuan");
                    Check(aTq.GetProperty("tongDon").GetInt32() == bTq.GetProperty("tongDon").GetInt32(), $"Store {storeId} ProductStats: tongDon");
                    Check(aTq.GetProperty("hoanTat").GetInt32() == bTq.GetProperty("hoanTat").GetInt32(), $"Store {storeId} ProductStats: hoanTat");
                    Check(aTq.GetProperty("huy").GetInt32() == bTq.GetProperty("huy").GetInt32(), $"Store {storeId} ProductStats: huy");

                    var bSp = baseStats.GetProperty("sanPham");
                    var aSp = actualStats.GetProperty("sanPham");
                    Check(aSp.GetArrayLength() == bSp.GetArrayLength(), $"Store {storeId} ProductStats product count ({aSp.GetArrayLength()} items)");
                    for (int i = 0; i < aSp.GetArrayLength(); i++)
                    {
                        var aItem = aSp[i];
                        var bItem = bSp[i];
                        Check(aItem.GetProperty("maSanPham").GetInt32() == bItem.GetProperty("maSanPham").GetInt32(), $"Store {storeId} Prod #{i} maSanPham");
                        Check(aItem.GetProperty("tonKho").GetInt32() == bItem.GetProperty("tonKho").GetInt32(), $"Store {storeId} Prod #{i} tonKho");
                        Check(aItem.GetProperty("dangGiu").GetInt32() == bItem.GetProperty("dangGiu").GetInt32(), $"Store {storeId} Prod #{i} dangGiu");
                        Check(aItem.GetProperty("expiredUnits").GetInt32() == bItem.GetProperty("expiredUnits").GetInt32(), $"Store {storeId} Prod #{i} expiredUnits");
                        Check(aItem.GetProperty("within3Units").GetInt32() == bItem.GetProperty("within3Units").GetInt32(), $"Store {storeId} Prod #{i} within3Units");
                        Check(aItem.GetProperty("within7Units").GetInt32() == bItem.GetProperty("within7Units").GetInt32(), $"Store {storeId} Prod #{i} within7Units");
                        Check(aItem.GetProperty("soLuongBan").GetInt32() == bItem.GetProperty("soLuongBan").GetInt32(), $"Store {storeId} Prod #{i} soLuongBan");
                        Check(aItem.GetProperty("doanhSo").GetDecimal() == bItem.GetProperty("doanhSo").GetDecimal(), $"Store {storeId} Prod #{i} doanhSo");
                    }
                }

                // Check 4: RecentOrders
                if (root.TryGetProperty($"store_{storeId}_recentOrders", out var baseOrders))
                {
                    var actualOrdersJson = JsonSerializer.Serialize(baselineData[$"store_{storeId}_recentOrders"]);
                    using var actualOrdersDoc = JsonDocument.Parse(actualOrdersJson);
                    var actualOrders = actualOrdersDoc.RootElement;

                    Check(actualOrders.GetProperty("total").GetInt32() == baseOrders.GetProperty("total").GetInt32(), $"Store {storeId} RecentOrders: total");
                    var aItems = actualOrders.GetProperty("items");
                    var bItems = baseOrders.GetProperty("items");
                    Check(aItems.GetArrayLength() == bItems.GetArrayLength(), $"Store {storeId} RecentOrders: items count");
                    for (int i = 0; i < aItems.GetArrayLength(); i++)
                    {
                        var a = aItems[i];
                        var b = bItems[i];
                        Check(a.GetProperty("MaDonHang").GetInt32() == b.GetProperty("MaDonHang").GetInt32(), $"Store {storeId} Order #{i} id");
                        Check(a.GetProperty("previewName").GetString() == b.GetProperty("previewName").GetString(), $"Store {storeId} Order #{i} previewName");
                        Check(a.GetProperty("previewImage").GetString() == b.GetProperty("previewImage").GetString(), $"Store {storeId} Order #{i} previewImage");
                    }
                }

                // Check 5: DashboardAnalytics.Read
                if (root.TryGetProperty($"store_{storeId}_analytics", out var baseAnalytics))
                {
                    var actualAnalyticsJson = JsonSerializer.Serialize(baselineData[$"store_{storeId}_analytics"]);
                    using var actualAnalyticsDoc = JsonDocument.Parse(actualAnalyticsJson);
                    var actualAnalytics = actualAnalyticsDoc.RootElement;

                    var bCur = baseAnalytics.GetProperty("current");
                    var aCur = actualAnalytics.GetProperty("current");
                    Check(aCur.GetProperty("revenue").GetDecimal() == bCur.GetProperty("revenue").GetDecimal(), $"Store {storeId} Analytics current revenue: {aCur.GetProperty("revenue").GetDecimal():N0} đ");
                    Check(aCur.GetProperty("orders").GetDecimal() == bCur.GetProperty("orders").GetDecimal(), $"Store {storeId} Analytics current orders");
                    Check(aCur.GetProperty("completed").GetDecimal() == bCur.GetProperty("completed").GetDecimal(), $"Store {storeId} Analytics current completed");
                    Check(aCur.GetProperty("cancelled").GetDecimal() == bCur.GetProperty("cancelled").GetDecimal(), $"Store {storeId} Analytics current cancelled");
                    Check(aCur.GetProperty("units").GetDecimal() == bCur.GetProperty("units").GetDecimal(), $"Store {storeId} Analytics current units");

                    var bTop = baseAnalytics.GetProperty("topProducts");
                    var aTop = actualAnalytics.GetProperty("topProducts");
                    Check(aTop.GetArrayLength() == bTop.GetArrayLength(), $"Store {storeId} Analytics topProducts count");
                    for (int i = 0; i < aTop.GetArrayLength(); i++)
                    {
                        Check(aTop[i].GetProperty("productId").GetInt32() == bTop[i].GetProperty("productId").GetInt32(), $"Store {storeId} TopProd #{i} id");
                        Check(aTop[i].GetProperty("units").GetInt32() == bTop[i].GetProperty("units").GetInt32(), $"Store {storeId} TopProd #{i} units");
                    }
                }
            }

            Console.WriteLine("\nALL BASELINE VALIDATION CHECKS PASSED WITH 100% MATCH!");

            Console.WriteLine("\n--- DATABASE INDEX AUDIT ---");
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync();
            using (var cmd = conn.CreateCommand())
            {
                cmd.CommandText = @"
                    SELECT t.name AS TableName, i.name AS IndexName, i.is_unique,
                           STRING_AGG(c.name, ', ') WITHIN GROUP (ORDER BY ic.key_ordinal) AS KeyColumns
                    FROM sys.indexes i
                    JOIN sys.tables t ON i.object_id = t.object_id
                    JOIN sys.index_columns ic ON ic.object_id = t.object_id AND ic.index_id = i.index_id
                    JOIN sys.columns c ON c.object_id = t.object_id AND c.column_id = ic.column_id
                    WHERE t.name IN ('LichSuDonHang', 'ChiTietDonHang', 'DonHang', 'LoSanPham', 'SoCaiVi')
                    GROUP BY t.name, i.name, i.is_unique
                    ORDER BY t.name, i.name;";
                using var reader = await cmd.ExecuteReaderAsync();
                while (await reader.ReadAsync())
                {
                    Console.WriteLine($"[{reader["TableName"]}] {reader["IndexName"]} (Unique: {reader["is_unique"]}) -> {reader["KeyColumns"]}");
                }
            }

            Console.WriteLine("\n--- EXECUTION PLAN INSPECTION (SHOWPLAN_TEXT) ---");
            using (var pcmd = conn.CreateCommand())
            {
                pcmd.CommandText = "SET SHOWPLAN_TEXT ON;";
                await pcmd.ExecuteNonQueryAsync();
            }

            async Task PrintPlan(string label, string sql)
            {
                Console.WriteLine($"\n>> Execution Plan for {label}:");
                using var pcmd = conn.CreateCommand();
                pcmd.CommandText = sql;
                using var preader = await pcmd.ExecuteReaderAsync();
                while (await preader.ReadAsync())
                {
                    var line = preader[0].ToString();
                    if (!string.IsNullOrWhiteSpace(line))
                        Console.WriteLine("   " + line);
                }
            }

            await PrintPlan("LichSuDonHang completion events", @"
                SELECT h.MaDonHang, MAX(h.ThoiGian) AS At
                FROM dbo.LichSuDonHang h
                JOIN dbo.DonHang o ON h.MaDonHang = o.MaDonHang
                WHERE h.TrangThaiMoi = 'COMPLETED' AND o.TrangThaiDonHang = 'COMPLETED' AND o.MaCuaHang = 1
                GROUP BY h.MaDonHang;");

            await PrintPlan("LoSanPham Dashboard inventory aggregation", @"
                SELECT 
                    SUM(lot.SoLuongTon) AS TotalUnits,
                    SUM(CASE WHEN lot.HanSuDung <= GETUTCDATE() THEN lot.SoLuongTon ELSE 0 END) AS ExpiredUnits
                FROM dbo.LoSanPham lot
                JOIN dbo.SanPham p ON lot.MaSanPham = p.MaSanPham
                WHERE p.MaCuaHang = 1 AND lot.TrangThai NOT IN ('DISPOSED', 'RETURNED');");

            using (var pcmd = conn.CreateCommand())
            {
                pcmd.CommandText = "SET SHOWPLAN_TEXT OFF;";
                await pcmd.ExecuteNonQueryAsync();
            }
        }
        else
        {
            await File.WriteAllTextAsync(baselineFilePath, JsonSerializer.Serialize(baselineData, new JsonSerializerOptions { WriteIndented = true }));
            Console.WriteLine($"\nBaseline data written to {baselineFilePath}");
        }

        Console.WriteLine("\n==========================================================");
        Console.WriteLine("AUDIT COMPLETED SUCCESSFULLY");
        Console.WriteLine("==========================================================");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception("FAILED: " + message);
        Console.WriteLine("  [OK] " + message);
    }
}
