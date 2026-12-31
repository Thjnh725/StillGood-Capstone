using System.Data.Common;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using StillGood.Api.V2.Services.Interfaces;
using StillGood.Api.V2.Services.Notifications;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

// Opt-in integration checks. Reads the existing local DB, never saves or seeds data.
internal static class QueryAuditTests
{
    public static async Task Run()
    {
        var counter = new ReadCounter();
        var options = new DbContextOptionsBuilder<V2DbContext>()
            .UseSqlServer(Environment.GetEnvironmentVariable("QUERY_AUDIT_CONNECTION")
                ?? "Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True")
            .AddInterceptors(counter, new RejectWrites()).Options;
        await using var db = new V2DbContext(options);
        var ct = CancellationToken.None;
        static JsonElement Json(object value) => JsonSerializer.SerializeToElement(value);
        static void Check(bool ok, string message)
        {
            if (!ok) throw new Exception(message);
            Console.WriteLine("PASS " + message);
        }
        var store = await db.CuaHang.AsNoTracking().OrderByDescending(s => db.DonHang.Count(o => o.MaCuaHang == s.MaCuaHang)).FirstAsync();
        var seller = new RequestActor(store.MaNguoiBan, "Seller");
        var ownership = new OwnershipService(db);
        var service = new StoreService(db, ownership);
        counter.Count = 0;
        var dashboard = Json(await service.Dashboard(seller, store.MaCuaHang, ct));
        var dashboardCommands = counter.Count;
        Check(dashboard.GetProperty("orders").GetInt32() == await db.DonHang.CountAsync(o => o.MaCuaHang == store.MaCuaHang), "dashboard total matches baseline");
        Check(dashboard.GetProperty("pending").GetInt32() == await db.DonHang.CountAsync(o => o.MaCuaHang == store.MaCuaHang && (o.TrangThaiDonHang == "PENDING_CONFIRMATION" || o.TrangThaiDonHang == "PENDING_PAYMENT")), "dashboard pending matches the seller pending tab");
        Check(dashboardCommands == 9, "dashboard executes 9 queries including historical expiry sales");
        var to = DateTime.UtcNow; var from = to.AddDays(-366);
        var stats = Json(await service.ProductStats(seller, store.MaCuaHang, from, to, ct));
        var orders = db.DonHang.Where(o => o.MaCuaHang == store.MaCuaHang && o.NgayDatHang >= from && o.NgayDatHang < to);
        Check(stats.GetProperty("tongQuan").GetProperty("tongDon").GetInt32() == await orders.CountAsync(), "product stats total matches baseline");
        Check(stats.GetProperty("tongQuan").GetProperty("hoanTat").GetInt32() == await orders.CountAsync(o => o.TrangThaiDonHang == "COMPLETED"), "product stats completed matches baseline");
        var emptyStats = Json(await service.ProductStats(seller, store.MaCuaHang, DateTime.UtcNow.AddYears(5), DateTime.UtcNow.AddYears(5).AddDays(1), ct));
        Check(emptyStats.GetProperty("tongQuan").GetProperty("tongDon").GetInt32() == 0, "empty aggregate returns zeros");
        var category = new CategoryService(db, ownership);
        counter.Count = 0;
        var actualCategories = Json(await category.Get(seller, ct));
        Check(counter.Count == 1, "seller categories execute one SQL query");
        var storeIds = await db.CuaHang.Where(s => s.MaNguoiBan == seller.Id).Select(s => s.MaCuaHang).ToArrayAsync();
        var expectedIds = await db.DanhMuc.Where(c => c.TrangThai && (c.MaCuaHang == null || storeIds.Contains(c.MaCuaHang.Value))).Select(c => c.MaDanhMuc).ToArrayAsync();
        Check(actualCategories.EnumerateArray().Select(c => c.GetProperty("MaDanhMuc").GetInt32()).Order().SequenceEqual(expectedIds.Order()), "category access scope unchanged");
        counter.Count = 0;
        var approval = new ApprovalService(db);
        var overview = Json(await approval.Overview(new RequestActor(0, "Admin"), ct));
        Check(counter.Count == 10, "admin overview executes 10 queries (previously 17)");
        Check(overview.GetProperty("tongDonHang").GetInt32() == await db.DonHang.CountAsync(), "admin total matches baseline");
        Check(overview.GetProperty("donHoanThanh").GetInt32() == await db.DonHang.CountAsync(o => o.TrangThaiDonHang == "COMPLETED"), "admin completed matches baseline");
        var finance = Json(await approval.StoreFinance(new RequestActor(0, "Admin"), ct));
        Check(finance.GetArrayLength() == await db.CuaHang.CountAsync(s => s.TrangThaiXetDuyet == "APPROVED"), "finance retains all approved stores");
        var buyerId = await db.GioHang.OrderByDescending(c => db.ChiTietGioHang.Count(i => i.MaGioHang == c.MaGioHang)).Select(c => c.MaNguoiMua).FirstAsync();
        var lots = await (from c in db.GioHang join i in db.ChiTietGioHang on c.MaGioHang equals i.MaGioHang where c.MaNguoiMua == buyerId select i.MaLo).ToListAsync();
        counter.Count = 0;
        var vouchers = Json(await new VoucherService(db, new NotificationService(db, new NotificationQueue())).Available(new RequestActor(buyerId, "Buyer"), lots, ct));
        Check(counter.Count <= 4, "available vouchers use at most 4 queries regardless of cart/candidate size");
        Check(vouchers.ValueKind == JsonValueKind.Array, "voucher response remains array");
        var usage = await db.SuDungKhuyenMai.AsNoTracking().Where(x => x.TrangThai != "RELEASED")
            .Select(x => new { x.MaNguoiMua, x.MaKhuyenMai, x.MaNhomDonHang }).ToListAsync();
        var groupedUsage = await db.SuDungKhuyenMai.Where(x => x.TrangThai != "RELEASED")
            .Select(x => new { x.MaNguoiMua, x.MaKhuyenMai, x.MaNhomDonHang }).Distinct()
            .GroupBy(x => new { x.MaNguoiMua, x.MaKhuyenMai })
            .Select(g => new { g.Key.MaNguoiMua, g.Key.MaKhuyenMai, Count = g.Count() }).ToListAsync();
        Check(groupedUsage.All(g => g.Count == usage.Where(x => x.MaNguoiMua == g.MaNguoiMua && x.MaKhuyenMai == g.MaKhuyenMai).Select(x => x.MaNhomDonHang).Distinct().Count()),
            "batched voucher counts retain distinct groups including nullable legacy group IDs");
        var cutoff = DateTime.UtcNow;
        var countedViolations = await (from v in db.ViPham join s in db.CuaHang on v.MaCuaHang equals s.MaCuaHang
            where s.TrangThaiXetDuyet == "APPROVED" && s.TrangThaiHoatDong == "ACTIVE" && s.MucViPham < 4
                && v.MaKhieuNai != null && v.ThoiGian > cutoff.AddDays(-30) && (s.KhoaTuLuc == null || v.ThoiGian > s.KhoaTuLuc)
            group v by v.MaCuaHang into g select new { Id = g.Key, Count = g.Select(x => x.MaKhieuNai).Distinct().Count() }).ToDictionaryAsync(x => x.Id, x => x.Count);
        var eligibleStores = await db.CuaHang.AsNoTracking().Where(s => s.TrangThaiXetDuyet == "APPROVED" && s.TrangThaiHoatDong == "ACTIVE" && s.MucViPham < 4).ToListAsync();
        foreach (var s in eligibleStores)
        {
            var since = StillGood.Api.V2.Domain.ViolationRules.CountFrom(cutoff, 30, s.KhoaTuLuc);
            var expected = await db.ViPham.Where(v => v.MaCuaHang == s.MaCuaHang && v.MaKhieuNai != null && v.ThoiGian > since).Select(v => v.MaKhieuNai).Distinct().CountAsync();
            Check(countedViolations.GetValueOrDefault(s.MaCuaHang) == expected, "batched violation count matches per-store lock cutoff " + s.MaCuaHang);
        }

        // Disable decisions, while executing the real grouped violation count on SQL Server.
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["Violations:WarningCount"] = int.MaxValue.ToString(), ["Violations:LockCount"] = int.MaxValue.ToString()
        }).Build();
        db.ChangeTracker.Clear(); counter.Count = 0;
        await new ViolationService(db, null!, config).AutoEvaluate(DateTime.UtcNow, ct);
        Check(counter.Count == 2, "auto-evaluate uses two queries independent of store count");
        Check(!db.ChangeTracker.HasChanges(), "violation read verification changes no entities");
        var products = Json(await new ProductService(db, ownership).Get(new RequestActor(0, "Buyer"), null, null, 1, 20, ct));
        Check(products.GetProperty("items").GetArrayLength() <= 20, "public product pagination preserved");
        var alertSellerId = await (from a in db.CanhBaoHanSuDung
            join l in db.LoSanPham on a.MaLo equals l.MaLo
            join p in db.SanPham on l.MaSanPham equals p.MaSanPham
            join s in db.CuaHang on p.MaCuaHang equals s.MaCuaHang
            group a by s.MaNguoiBan into g
            orderby g.Count() descending
            select g.Key).FirstOrDefaultAsync(ct);
        if (alertSellerId > 0)
        {
            counter.Count = 0;
            var alerts = Json(await new InventoryService(db, ownership).Alerts(new RequestActor(alertSellerId, "Seller"), ct));
            Check(counter.Count == 1, "inventory alerts executes one SQL query");
            var seenExpired = false;
            var prevActiveDays = int.MinValue;
            foreach (var item in alerts.EnumerateArray())
            {
                var expired = item.GetProperty("LoaiCanhBao").GetString() == "EXPIRED" || item.GetProperty("SoNgayConLai").GetInt32() <= 0;
                if (expired) seenExpired = true;
                else
                {
                    Check(!seenExpired, "inventory alerts never place unexpired rows after expired rows");
                    var days = item.GetProperty("SoNgayConLai").GetInt32();
                    Check(days >= prevActiveDays, "unexpired inventory alerts stay ordered nearest expiry first");
                    prevActiveDays = days;
                }
            }
        }
        var services = new ServiceCollection();
        services.AddDbContext<V2DbContext>(o => o.UseSqlServer(db.Database.GetConnectionString()).AddInterceptors(counter, new RejectWrites()));
        services.AddSingleton<NotificationQueue>();
        services.AddScoped<INotificationService, NotificationService>();
        await using var provider = services.BuildServiceProvider();
        var reminder = new PickupReminderWorker(provider.GetRequiredService<IServiceScopeFactory>(), NullLogger<PickupReminderWorker>.Instance);
        counter.Count = 0;
        var runOnce = typeof(PickupReminderWorker).GetMethod("RunOnce", System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!;
        await (Task)runOnce.Invoke(reminder, new object[] { DateTime.UtcNow, ct })!;
        Check(counter.Count == 1, "pickup reminder uses one anti-exists query; notifications stay in test memory");
        Console.WriteLine("Query integration checks passed; no database writes.");
    }

    private sealed class ReadCounter : DbCommandInterceptor
    {
        public int Count;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (!command.CommandText.TrimStart().StartsWith("SELECT", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Read-only audit rejected non-SELECT SQL.");
            Count++;
            return ValueTask.FromResult(result);
        }
    }
    private sealed class RejectWrites : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
            => throw new InvalidOperationException("Read-only audit cannot save changes.");
    }
}
