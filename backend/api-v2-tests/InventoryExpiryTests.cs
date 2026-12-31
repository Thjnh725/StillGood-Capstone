using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain.Pricing;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Notifications;

internal static class InventoryExpiryTests
{
    private static void Check(bool value, string name)
    {
        if (!value) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }

    public static void Rules()
    {
        var now = new DateTime(2026, 11, 11, 16, 59, 59, DateTimeKind.Utc);
        foreach (var (days, level) in new[] { (-1d, "EXPIRED"), (0d, "EXPIRED"),
            (0.5d, "SAME_DAY"), (1d, "URGENT"), (3d, "URGENT"), (3.01d, "MEDIUM"),
            (7d, "MEDIUM"), (7.01d, "LIGHT"), (14d, "LIGHT"), (14.01d, "NORMAL") })
            Check(ExpiryRules.Level(now.AddDays(days), now) == level, "expiry boundary " + days);
        var lot = new LoSanPham { HanSuDung = now.AddSeconds(1), TrangThai = "PAUSED",
            MucDoCanHan = "NORMAL", SoLuongTon = 8, SoLuongDaGiu = 3 };
        Check(ExpiryRules.Apply(lot, now) && lot.TrangThai == "PAUSED", "classify without activating paused lot");
        Check(!ExpiryRules.Apply(lot, now), "repeated pass is idempotent");
        Check(ExpiryRules.Apply(lot, now.AddSeconds(2)) && lot.TrangThai == "EXPIRED", "Vietnam midnight expiry");
        Check(lot.SoLuongTon == 8 && lot.SoLuongDaGiu == 3, "expiry preserves stock and reservations");
        Check(!Pricing.Sellable(lot, now.AddSeconds(2)), "expired lot cannot be sold");
        foreach (var state in new[] { "DISPOSED", "RETURNED" })
        {
            lot.TrangThai = state;
            Check(!ExpiryRules.Apply(lot, now) && lot.TrangThai == state, "preserve terminal state " + state);
        }
        foreach (var filter in new[] { new ExpiryFilter(-1), new ExpiryFilter(MaxDays: 3651),
            new ExpiryFilter(5, 2), new ExpiryFilter(Level: "UNKNOWN") })
        {
            try { filter.Validate(); throw new Exception("Invalid expiry filter accepted"); }
            catch (StillGood.Api.V2.Exceptions.ApiException) { Console.WriteLine("PASS reject invalid expiry range/level " + filter); }
        }
    }

    // Opt-in: creates a uniquely named, disposable database on localhost only.
    // Never reads appsettings, environment connection strings or deployment credentials.
    public static async Task LocalDatabase()
    {
        var name = "StillGood_ExpiryTest_" + Guid.NewGuid().ToString("N");
        var masterString = "Server=localhost;Database=master;Integrated Security=true;Encrypt=false;TrustServerCertificate=true;Connect Timeout=5";
        await using var master = new SqlConnection(masterString);
        await master.OpenAsync();
        await new SqlCommand($"CREATE DATABASE [{name}]", master).ExecuteNonQueryAsync();
        var connection = new SqlConnectionStringBuilder(masterString) { InitialCatalog = name }.ConnectionString;
        try
        {
            await using (var sql = new SqlConnection(connection))
            {
                await sql.OpenAsync();
                foreach (var file in new[] { "DATABASE_SCHEMA_V2_EMPTY_DB.sql",
                    "migrations/20260930_lot_vi_tri_kho.sql", "migrations/20261006_notifications.sql",
                    "migrations/20260930_store_pickup_info.sql", "migrations/20261001_store_business_type.sql",
                    "migrations/20261006_pickup_slots.sql", "migrations/20261013_pickup_slot_specific_date.sql",
                    "migrations/20261008_carrier_region_pricing.sql", "migrations/20261020_shipping_workflow.sql", "migrations/20261021_momo_initiation_lease.sql",
                    "migrations/20261009_violations.sql", "migrations/20261020_store_lock_start.sql",
                    "migrations/20261009_vouchers.sql", "migrations/20261009_wallet.sql", "migrations/20261019_promotion_settlement.sql", "migrations/20261022_freeship_vouchers.sql",
                    "migrations/20261113_voucher_expiry_groups.sql",
                    "migrations/20261002_product_weight.sql", "migrations/20261111_sale_expiry_snapshot.sql", "SEED_DATABASE_V2.sql" })
                {
                    var script = await File.ReadAllTextAsync(Path.Combine("backend", "database", file));
                    foreach (var batch in System.Text.RegularExpressions.Regex.Split(script, @"(?im)^\s*GO\s*$"))
                    {
                        if (string.IsNullOrWhiteSpace(batch)) continue;
                        await new SqlCommand(batch, sql) { CommandTimeout = 120 }.ExecuteNonQueryAsync();
                    }
                }
                await new SqlCommand("SELECT MaLo,HanSuDung,SoLuongTon,SoLuongDaGiu,GiaBanThuCong INTO #ExpiryBefore FROM dbo.LoSanPham", sql).ExecuteNonQueryAsync();
                var metadataMigration = await File.ReadAllTextAsync("backend/database/migrations/20261113_lot_expiry_metadata.sql");
                await new SqlCommand(metadataMigration, sql).ExecuteNonQueryAsync();
                await new SqlCommand(metadataMigration, sql).ExecuteNonQueryAsync();
                var changedRows = (int)(await new SqlCommand("SELECT COUNT(*) FROM (SELECT MaLo,HanSuDung,SoLuongTon,SoLuongDaGiu,GiaBanThuCong FROM #ExpiryBefore EXCEPT SELECT MaLo,HanSuDung,SoLuongTon,SoLuongDaGiu,GiaBanThuCong FROM dbo.LoSanPham) d", sql).ExecuteScalarAsync())!;
                Check(changedRows == 0, "metadata migration twice preserves all legacy expiry, stock and prices");
                var mismatchedUnits = (int)(await new SqlCommand("SELECT COUNT(*) FROM dbo.LoSanPham l JOIN dbo.SanPham p ON p.MaSanPham=l.MaSanPham WHERE l.DonViTinh<>p.DonViTinh", sql).ExecuteScalarAsync())!;
                Check(mismatchedUnits == 0, "fresh schema seed preserves each product lot unit");
                await new SqlCommand("UPDATE dbo.LoSanPham SET TrangThai='DISPOSED',SoLuongTon=0; " +
                    "UPDATE dbo.LoSanPham SET TrangThai='ACTIVE',MucDoCanHan='NORMAL',SoLuongTon=8,SoLuongDaGiu=3,HanSuDung=DATEADD(hour,12,SYSUTCDATETIME()) WHERE MaLo=1", sql).ExecuteNonQueryAsync();
            }
            var options = new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(connection).Options;
            async Task<int> Pass()
            {
                await using var db = new V2DbContext(options);
                return await new InventoryService(db, new OwnershipService(db), new NotificationQueue()).ScanAll(default);
            }
            var passes = await Task.WhenAll(Pass(), Pass(), Pass());
            Check(passes.Sum() == 1, "concurrent instances transition only once");
            await using var verify = new V2DbContext(options);
            Check(await verify.CanhBaoHanSuDung.CountAsync(x => x.MaLo == 1) == 1, "one persisted expiry alert");
            Check(await verify.ThongBao.CountAsync(x => x.Loai == "HAN_SU_DUNG_SAME_DAY") == 1, "one durable seller inbox notification");
            Check(await Pass() == 0, "repeated worker pass makes no changes");
            await verify.LoSanPham.Where(x => x.MaLo == 1).ExecuteUpdateAsync(s => s.SetProperty(x => x.HanSuDung, DateTime.UtcNow.AddSeconds(-1)));
            Check(await Pass() == 1, "worker detects newly expired lot");
            var lot = await verify.LoSanPham.AsNoTracking().SingleAsync(x => x.MaLo == 1);
            Check(lot.TrangThai == "EXPIRED" && lot.MucDoCanHan == "EXPIRED", "state and level expire together");
            Check(lot.SoLuongTon == 8 && lot.SoLuongDaGiu == 3, "database reservations and stock unchanged");
            Check(await verify.ThongBao.CountAsync(x => x.Loai.StartsWith("HAN_SU_DUNG_")) == 2, "new level produces one additional notification");
            var alertCount = await verify.CanhBaoHanSuDung.CountAsync();
            await verify.LoSanPham.Where(x => x.MaLo == 1).ExecuteUpdateAsync(s => s.SetProperty(x => x.MucDoCanHan, "NORMAL")
                .SetProperty(x => x.TrangThai, "ACTIVE").SetProperty(x => x.HanSuDung, DateTime.UtcNow.AddDays(2)));
            await verify.Database.ExecuteSqlRawAsync("CREATE TRIGGER dbo.ExpiryTest_RejectNotification ON dbo.ThongBao INSTEAD OF INSERT AS THROW 51000, 'fixture failure', 1;");
            try
            {
                try { await Pass(); throw new Exception("Expected notification failure"); }
                catch (DbUpdateException) { Console.WriteLine("PASS injected notification failure aborts scan transaction"); }
            }
            finally { await verify.Database.ExecuteSqlRawAsync("DROP TRIGGER dbo.ExpiryTest_RejectNotification"); }
            Check(await verify.CanhBaoHanSuDung.CountAsync() == alertCount
                && await verify.LoSanPham.Where(x => x.MaLo == 1).Select(x => x.MucDoCanHan).SingleAsync() == "NORMAL",
                "failed notification rolls back lot transition and inventory alert together");
            Check(await Pass() == 1, "retry after rollback persists the transition");
            await InventoryWorkerTests.PersistedDelivery(options);
            await InventoryWorkerTests.Scheduling();
            await Catalog(verify);
            await Sales(verify);
            await LotManagementTests.Local(options);
            VoucherExpiryTests.Rules();
            ExpiryValueTests.Run();
            await VoucherExpiryTests.Local(options);
            await ExpiryValueTests.Local(options);
            FulfillmentTests.Rules();
            await FulfillmentTests.Local(options);
            FulfillmentRolloutTests.Rules();
            await FulfillmentRolloutTests.Local(options);
            await LocalBackupRestoreTests.Run(master, name);
        }
        finally
        {
            SqlConnection.ClearAllPools();
            await new SqlCommand($"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}]", master).ExecuteNonQueryAsync();
        }
    }

    private static async Task Catalog(V2DbContext db)
    {
        await db.Database.ExecuteSqlRawAsync("UPDATE dbo.NguoiBan SET TrangThaiTaiKhoan='ACTIVE',TrangThaiXetDuyet='APPROVED'; " +
            "UPDATE dbo.CuaHang SET TrangThaiHoatDong='ACTIVE',TrangThaiXetDuyet='APPROVED'; " +
            "UPDATE dbo.DanhMuc SET TrangThai=1; UPDATE dbo.SanPham SET TrangThai='ACTIVE'; " +
            "UPDATE dbo.LoSanPham SET TrangThai='ACTIVE',SoLuongTon=8,SoLuongDaGiu=0,NgayNhap=DATEADD(day,-1,SYSUTCDATETIME()),HanSuDung=DATEADD(day,2,SYSUTCDATETIME()) WHERE MaLo IN (1,2); " +
            "INSERT dbo.LoSanPham(MaSanPham,MaLoCuaNguoiBan,DonViTinh,NgayNhap,HanSuDung,SoLuongNhap,SoLuongTon,PhanTramGiamToiThieu,PhanTramGiamToiDa,TuDongDieuChinhGia,GiaBanThuCong,TrangThai) " +
            "VALUES(1,'TEST-FAR','test-unit',CAST(SYSUTCDATETIME() AS date),DATEADD(day,30,SYSUTCDATETIME()),10,10,0,0,0,1,'ACTIVE');");
        var service = new ProductService(db, new OwnershipService(db));
        static System.Text.Json.JsonElement Json(object o) => System.Text.Json.JsonSerializer.SerializeToElement(o,
            new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
        var actor = new RequestActor(0, "");
        var first = Json(await service.Get(actor, null, null, pageSize: 1, maxDays: 3, expiryLevel: "URGENT", sort: "latest"));
        Check(first.GetProperty("total").GetInt32() == 2 && first.GetProperty("items").GetArrayLength() == 1,
            "expiry filter total calculated before pagination");
        var second = Json(await service.Get(actor, null, null, page: 2, pageSize: 1, maxDays: 3, sort: "latest"));
        Check(second.GetProperty("items")[0].GetProperty("maSanPham").GetInt32() == 1,
            "second page contains remaining matching product");
        Check(second.GetProperty("items")[0].GetProperty("giaHienTai").GetDecimal() > 1,
            "cheaper distant lot excluded from displayed price");
        var expired = Json(await service.Get(actor, null, null, expiryLevel: "EXPIRED"));
        Check(expired.GetProperty("total").GetInt32() == 0, "expired filter cannot expose unsellable lots");
        var far = Json(await service.Get(actor, null, null, minDays: 20, maxDays: 40, sort: "price"));
        Check(far.GetProperty("total").GetInt32() == 1 && far.GetProperty("items")[0].GetProperty("giaHienTai").GetDecimal() == 1,
            "price sorting and display use the same eligible lot");
        var combined = Json(await service.Get(actor, "no-such-test-product", null, minDays: 1, maxDays: 3, minDiscount: 40));
        Check(combined.GetProperty("total").GetInt32() == 0, "search discount and expiry filters compose");
    }

    private static async Task Sales(V2DbContext db)
    {
        await db.Database.ExecuteSqlRawAsync("DECLARE @group uniqueidentifier=NEWID(); " +
            "INSERT dbo.NhomDonHang(MaNhomDonHang,MaNguoiMua,TongTienHang,TongThanhToan) VALUES(@group,1,0,0); " +
            "INSERT dbo.DonHang(MaNhomDonHang,MaNguoiMua,MaCuaHang,LoaiNhanHang,TenNguoiNhan,SDTNguoiNhan,TienHang,TongTien,TrangThaiDonHang,GhiChu) " +
            "VALUES(@group,1,1,'STORE_PICKUP','test','0900000000',0,0,'COMPLETED','expiry-fixture'); " +
            "DECLARE @order int=SCOPE_IDENTITY(); " +
            "INSERT dbo.ChiTietDonHang(MaDonHang,MaLo,TenSanPhamSnapshot,DonGiaGoc,PhanTramGiam,DonGia,SoLuong,MucDoCanHanLucBan,HanSuDungLucBan,ThoiDiemBan) " +
            "VALUES(@order,1,'test',0,0,0,3,'URGENT',DATEADD(day,2,SYSUTCDATETIME()),SYSUTCDATETIME()); " +
            "INSERT dbo.ChiTietDonHang(MaDonHang,MaLo,TenSanPhamSnapshot,DonGiaGoc,PhanTramGiam,DonGia,SoLuong) VALUES(@order,2,'legacy',0,0,0,5);");
        var orders = db.DonHang.Where(x => x.GhiChu == "expiry-fixture");
        var summary = System.Text.Json.JsonSerializer.SerializeToElement(await ExpirySalesReport.ForOrders(db, orders, default));
        Check(summary.GetProperty("soldUnits").GetInt32() == 8, "report counts completed sales");
        Check(summary.GetProperty("nearExpirySoldUnits").GetInt32() == 3, "report uses sale snapshot");
        Check(summary.GetProperty("unknownExpirySoldUnits").GetInt32() == 5, "legacy sales remain unknown");
        await db.LoSanPham.Where(x => x.MaLo == 1).ExecuteUpdateAsync(s => s.SetProperty(x => x.MucDoCanHan, "NORMAL")
            .SetProperty(x => x.HanSuDung, DateTime.UtcNow.AddDays(60)));
        var again = System.Text.Json.JsonSerializer.SerializeToElement(await ExpirySalesReport.ForOrders(db, orders, default));
        Check(again.GetRawText() == summary.GetRawText(), "changing current lot cannot rewrite sale history");
        await orders.ExecuteUpdateAsync(s => s.SetProperty(x => x.TrangThaiDonHang, "CANCELLED"));
        var cancelled = System.Text.Json.JsonSerializer.SerializeToElement(await ExpirySalesReport.ForOrders(db, orders, default));
        Check(cancelled.GetProperty("soldUnits").GetInt32() == 0, "cancelled orders excluded from sales");
    }
}
