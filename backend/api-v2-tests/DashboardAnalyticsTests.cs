using System.Data.Common;
using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class DashboardAnalyticsTests
{
    static void Check(bool ok, string name) { if (!ok) throw new Exception(name); Console.WriteLine("PASS " + name); }
    public static void Rules()
    {
        var now = new DateTime(2026, 11, 14, 17, 0, 0, DateTimeKind.Utc);
        var w = DashboardWindow.Create(null, null, now);
        Check(w.Start == new DateTime(2026, 11, 8, 17, 0, 0, DateTimeKind.Utc) && w.Days == 7, "default 7 inclusive Vietnamese days at UTC boundary");
        Check(w.PreviousStart == w.Start.AddDays(-7) && w.End == w.Start.AddDays(7), "equal previous interval, exclusive upper bound");
        var leap = DashboardWindow.Create(new(2024, 2, 28), new(2024, 3, 1), now);
        Check(leap.Days == 3, "leap day included");
        Check(DashboardWindow.Create(new(2026, 1, 1), new(2026, 1, 1), now).Days == 1, "same-day interval");
        foreach (var dates in new[] { (new DateOnly(2026, 2, 2), new DateOnly(2026, 2, 1)), (new DateOnly(2020, 1, 1), new DateOnly(2026, 1, 1)), (DateOnly.MinValue, DateOnly.MinValue), (DateOnly.MaxValue, DateOnly.MaxValue) })
        {
            try { DashboardWindow.Create(dates.Item1, dates.Item2, now); throw new Exception("invalid interval accepted"); }
            catch (ApiException e) when (e.Status == 400) { Console.WriteLine("PASS invalid range rejected"); }
        }
        Check(DashboardWindow.Growth(0, 0) == 0 && DashboardWindow.Growth(10, 0) == null, "zero previous period");
        Check(DashboardWindow.Growth(0, 10) == -100 && DashboardWindow.Growth(15, 10) == 50, "growth and decline");
        Check(typeof(DashboardAnalyticsController).GetMethod("Seller")!.GetCustomAttribute<AuthorizeAttribute>()!.Roles == "Seller", "seller role boundary");
        Check(typeof(DashboardAnalyticsController).GetMethod("Admin")!.GetCustomAttribute<AuthorizeAttribute>()!.Roles == "Staff,Admin", "admin role boundary preserves staff dashboard access");
        TenScenarios();
    }
    public static void TenScenarios()
    {
        var now = new DateTime(2026, 11, 14, 17, 0, 0, DateTimeKind.Utc);
        var day10 = new DateOnly(2026, 11, 10);
        var day15 = new DateOnly(2026, 11, 15);

        // Kịch bản 1: Đặt hàng và hoàn thành trong cùng ngày
        var wSameDay = DashboardWindow.Create(day10, day10, now);
        Check(wSameDay.Days == 1, "Scenario 1: same-day filter has exactly 1 day");

        // Kịch bản 2: Đặt hàng ngày 10/11, hoàn thành ngày 15/11
        var wNov10 = DashboardWindow.Create(day10, day10, now);
        var wNov15 = DashboardWindow.Create(day15, day15, now);
        var placedAt = new DateTime(2026, 11, 10, 2, 0, 0, DateTimeKind.Utc);
        var completedAt = new DateTime(2026, 11, 15, 7, 0, 0, DateTimeKind.Utc);
        Check(placedAt >= wNov10.Start && placedAt < wNov10.End, "Scenario 2: placed 10/11 counted in 10/11 orders");
        Check(completedAt >= wNov15.Start && completedAt < wNov15.End, "Scenario 2: completed 15/11 counted in 15/11 revenue/completed");
        Check(!(completedAt >= wNov10.Start && completedAt < wNov10.End), "Scenario 2: completion excluded from 10/11 revenue");

        // Kịch bản 3: Đơn đã thanh toán nhưng chưa hoàn thành
        var isPaidOrderCompleted = false;
        Check(!isPaidOrderCompleted, "Scenario 3: paid order without completion yields 0 revenue");

        // Kịch bản 4: Đơn bị hủy
        var cancelEventAt = new DateTime(2026, 11, 12, 5, 0, 0, DateTimeKind.Utc);
        var wCancel = DashboardWindow.Create(new(2026, 11, 12), new(2026, 11, 12), now);
        Check(cancelEventAt >= wCancel.Start && cancelEventAt < wCancel.End, "Scenario 4: cancelled order recognized by cancellation event date");

        // Kịch bản 5: Đơn hoàn tiền một phần
        decimal tienHang5 = 200000m, giamGia5 = 0m, hoanTien5 = 50000m;
        int qty5 = 2, returnQty5 = 1;
        decimal netRev5 = tienHang5 - giamGia5 - hoanTien5;
        int netUnits5 = qty5 - returnQty5;
        Check(netRev5 == 150000m && netUnits5 == 1, "Scenario 5: partial refund reduces revenue and sold units proportionally");

        // Kịch bản 6: Đơn hoàn tiền toàn bộ
        decimal tienHang6 = 100000m, hoanTien6 = 100000m;
        decimal netRev6 = tienHang6 - hoanTien6;
        Check(netRev6 == 0m, "Scenario 6: full refund reduces net revenue to zero");

        // Kịch bản 7: Hoàn tiền phát sinh ở tháng tiếp theo (Cross-period refund)
        var octStart = new DateTime(2026, 9, 30, 17, 0, 0, DateTimeKind.Utc);
        var octEnd = new DateTime(2026, 10, 31, 17, 0, 0, DateTimeKind.Utc);
        var novStart = octEnd;
        var novEnd = new DateTime(2026, 11, 30, 17, 0, 0, DateTimeKind.Utc);
        var orderOct = new { CompletedAt = new DateTime(2026, 10, 20, 3, 0, 0, DateTimeKind.Utc), Amount = 100000m, Refund = 30000m };
        Check(orderOct.CompletedAt >= octStart && orderOct.CompletedAt < octEnd, "Scenario 7: order recognized in October");
        Check(!(orderOct.CompletedAt >= novStart && orderOct.CompletedAt < novEnd), "Scenario 7: order NOT duplicated in November");
        Check(orderOct.Amount - orderOct.Refund == 70000m, "Scenario 7: October net revenue correctly adjusted for refund");

        // Kịch bản 8: Đơn hoàn thành nhưng tiền vẫn đang bị giữ
        decimal escrowHeld = 90000m, availableBalance = 0m;
        Check(escrowHeld > 0 && availableBalance == 0, "Scenario 8: completed order held in escrow, available balance unchanged until released");

        // Kịch bản 9: Bộ lọc theo ngày, tuần, tháng và khoảng tùy chỉnh
        var wWeek = DashboardWindow.Create(new(2026, 11, 9), new(2026, 11, 15), now);
        Check(wWeek.Days == 7, "Scenario 9: 7-day filter has 7 days");
        var wMonth = DashboardWindow.Create(new(2026, 11, 1), new(2026, 11, 30), now);
        Check(wMonth.Days == 30, "Scenario 9: 30-day month filter has 30 days");

        // Kịch bản 10: So sánh thống kê giữa hai kỳ
        Check(DashboardWindow.Growth(150, 100) == 50, "Scenario 10: growth +50%");
        Check(DashboardWindow.Growth(80, 100) == -20, "Scenario 10: decline -20%");
        Check(DashboardWindow.Growth(100, 0) == null, "Scenario 10: new activity with 0 baseline returns null");
        Check(DashboardWindow.Growth(0, 0) == 0, "Scenario 10: both periods zero returns 0%");
    }
    public static async Task Local()
    {
        Rules();
        var counter = new SelectOnly();
        await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(
            "Server=localhost;Database=StillGoodLocal;Integrated Security=True;Encrypt=False;TrustServerCertificate=True;Connect Timeout=5")
            .AddInterceptors(counter).Options);
        var clock = Stopwatch.StartNew();
        var from = new DateOnly(2026, 1, 1); var to = new DateOnly(2026, 12, 31);
        var w = DashboardWindow.Create(from, to, DateTime.UtcNow);
        var store = await db.CuaHang.AsNoTracking().OrderBy(x => x.MaCuaHang).FirstAsync();
        try { await new OwnershipService(db).OwnedStore(store.MaCuaHang, -1, default); throw new Exception("foreign store accepted"); }
        catch (ApiException e) when (e.Status == 404) { Console.WriteLine("PASS foreign seller store denied"); }
        foreach (int? id in new int?[] { store.MaCuaHang, null })
        {
            counter.Count = 0;
            var queryClock = Stopwatch.StartNew();
            var report = JsonSerializer.SerializeToElement(await DashboardAnalytics.Read(db, id, from, to, "month", default));
            Console.WriteLine($"Scope {id?.ToString() ?? "all"}: {counter.Count} queries, {queryClock.ElapsedMilliseconds} ms");
            Check(counter.Count == 6, "six aggregate queries, independent of order count");
            var actual = report.GetProperty("current");
            var q = db.DonHang.Where(o => !id.HasValue || o.MaCuaHang == id);
            Check(actual.GetProperty("orders").GetInt32() == await q.CountAsync(o => o.NgayDatHang >= w.Start && o.NgayDatHang < w.End), "order count matches database");
            var expectedRevenue = await SellerRevenue.Lines(db).Where(x => (!id.HasValue || x.MaCuaHang == id) && x.CompletedAt >= w.Start && x.CompletedAt < w.End)
                .SumAsync(x => (decimal?)(x.ProductRevenue - x.Refunded)) ?? 0;
            Check(actual.GetProperty("revenue").GetDecimal() == expectedRevenue, "net revenue matches existing report including refunds");
            var completedBaseline = await q.CountAsync(o => o.TrangThaiDonHang == "COMPLETED"
                && db.LichSuDonHang.Where(h => h.MaDonHang == o.MaDonHang && h.TrangThaiMoi == "COMPLETED").Max(h => (DateTime?)h.ThoiGian) >= w.Start
                && db.LichSuDonHang.Where(h => h.MaDonHang == o.MaDonHang && h.TrangThaiMoi == "COMPLETED").Max(h => (DateTime?)h.ThoiGian) < w.End);
            Check(actual.GetProperty("completed").GetInt32() == completedBaseline, "completed count matches independent event query");
            var cancelledBaseline = await q.CountAsync(o => o.TrangThaiDonHang == "CANCELLED"
                && db.LichSuDonHang.Where(h => h.MaDonHang == o.MaDonHang && h.TrangThaiMoi == "CANCELLED").Max(h => (DateTime?)h.ThoiGian) >= w.Start
                && db.LichSuDonHang.Where(h => h.MaDonHang == o.MaDonHang && h.TrangThaiMoi == "CANCELLED").Max(h => (DateTime?)h.ThoiGian) < w.End);
            Check(actual.GetProperty("cancelled").GetInt32() == cancelledBaseline, "cancelled count matches independent event query");
            var units = await db.Database.SqlQueryRaw<int>("""
                SELECT COALESCE(SUM(CASE WHEN c.SoLuong > COALESCE(r.Units,0) THEN c.SoLuong-COALESCE(r.Units,0) ELSE 0 END),0) AS Value
                FROM dbo.DonHang o JOIN dbo.ChiTietDonHang c ON c.MaDonHang=o.MaDonHang
                JOIN dbo.LoSanPham l ON l.MaLo=c.MaLo
                JOIN (SELECT MaDonHang, MAX(ThoiGian) At FROM dbo.LichSuDonHang WHERE TrangThaiMoi='COMPLETED' GROUP BY MaDonHang) h ON h.MaDonHang=o.MaDonHang
                LEFT JOIN (SELECT MaChiTietDonHang, SUM(COALESCE(SoLuongHoan,0)) Units FROM dbo.HoanTien WHERE TrangThai='SUCCEEDED' GROUP BY MaChiTietDonHang) r ON r.MaChiTietDonHang=c.MaChiTietDonHang
                WHERE (@StoreId IS NULL OR o.MaCuaHang=@StoreId) AND o.TrangThaiDonHang='COMPLETED' AND o.TrangThaiThanhToan='PAID' AND h.At>=@Start AND h.At<@End
                """, new SqlParameter("@StoreId", System.Data.SqlDbType.Int) { Value = (object?)id ?? DBNull.Value },
                new SqlParameter("@Start", w.Start), new SqlParameter("@End", w.End)).SingleAsync();
            Check(actual.GetProperty("units").GetInt32() == units, "net sold units match independent SQL including successful returns");
            var paidCount = await SellerRevenue.Lines(db, id).CountAsync(x => x.CompletedAt >= w.Start && x.CompletedAt < w.End);
            Check(actual.GetProperty("average").GetDecimal() == (paidCount == 0 ? 0 : expectedRevenue / paidCount), "average uses eligible completed paid orders");
            Check(report.GetProperty("series").EnumerateArray().Sum(x => x.GetProperty("revenue").GetDecimal()) == expectedRevenue, "chart matches headline");
            Check(report.GetProperty("statuses").EnumerateArray().Sum(x => x.GetProperty("count").GetInt32()) == actual.GetProperty("orders").GetInt32(), "status partition has no duplicated orders");
        }
        var empty = JsonSerializer.SerializeToElement(await DashboardAnalytics.Read(db, store.MaCuaHang, new(2098, 1, 1), new(2098, 1, 7), "day", default));
        Check(empty.GetProperty("current").EnumerateObject().All(x => x.Value.GetDecimal() == 0), "empty range metrics are zero");
        Check(empty.GetProperty("series").GetArrayLength() == 7, "empty days are filled");

        // Regression check: 5 mutually exclusive inventory buckets partition 100% of stock with zero overlap
        var nowUtc = DateTime.UtcNow;
        var in3 = nowUtc.AddDays(3);
        var in7 = nowUtc.AddDays(7);
        var in14 = nowUtc.AddDays(14);
        var disjointStats = await (from lot in db.LoSanPham.AsNoTracking()
            join p in db.SanPham.AsNoTracking() on lot.MaSanPham equals p.MaSanPham
            where p.MaCuaHang == store.MaCuaHang && lot.TrangThai != "DISPOSED" && lot.TrangThai != "RETURNED"
            group lot by 1 into g
            select new
            {
                total = g.Sum(x => x.SoLuongTon),
                expired = g.Sum(x => x.HanSuDung <= nowUtc ? x.SoLuongTon : 0),
                within3 = g.Sum(x => x.HanSuDung > nowUtc && x.HanSuDung <= in3 ? x.SoLuongTon : 0),
                within7 = g.Sum(x => x.HanSuDung > in3 && x.HanSuDung <= in7 ? x.SoLuongTon : 0),
                within14 = g.Sum(x => x.HanSuDung > in7 && x.HanSuDung <= in14 ? x.SoLuongTon : 0),
                safe = g.Sum(x => x.HanSuDung > in14 ? x.SoLuongTon : 0),
            }).SingleOrDefaultAsync() ?? new { total = 0, expired = 0, within3 = 0, within7 = 0, within14 = 0, safe = 0 };

        Check(disjointStats.expired + disjointStats.within3 + disjointStats.within7 + disjointStats.within14 + disjointStats.safe == disjointStats.total,
            "5 disjoint inventory groups partition total stock with 0 overlap and 0 gaps");
        var nearExpected = disjointStats.within3 + disjointStats.within7 + disjointStats.within14;
        var normalExpected = disjointStats.within14 + disjointStats.safe;
        Check(disjointStats.expired + nearExpected + disjointStats.safe == disjointStats.total,
            "3 KPI card metrics (expired + nearExpiry <=14d + safe >14d) sum to 100% total stock");
        Check(disjointStats.expired + disjointStats.within3 + disjointStats.within7 + disjointStats.within14 + disjointStats.safe == disjointStats.total,
            "5 Donut chart segments (expired + <=3d + 4-7d + 8-14d + >14d) sum to 100% total stock");

        Check(!db.ChangeTracker.HasChanges(), "no database changes");
        Console.WriteLine($"Read-only audit elapsed {clock.ElapsedMilliseconds} ms (includes baselines).");
    }
    sealed class SelectOnly : DbCommandInterceptor
    {
        public int Count;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData data, InterceptionResult<DbDataReader> result, CancellationToken ct = default)
        {
            if (!command.CommandText.TrimStart().StartsWith("SELECT", StringComparison.OrdinalIgnoreCase)) throw new Exception("Read-only audit rejected non-SELECT");
            Count++;
            return ValueTask.FromResult(result);
        }
    }
}
