using System.Data.Common;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.DTOs.Refunds;
using StillGood.Api.V2.DTOs.Wallet;
using StillGood.Api.V2.DTOs.Products;
using StillGood.Api.V2.Services.Notifications;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Interfaces;

// Never loads appsettings, .env, Azure credentials or any application database.
// This suite creates and drops ONLY its own uniquely named localhost database.
internal static class WalletFreezeTests
{
    private static readonly IConfiguration Config = new ConfigurationBuilder().Build();
    private static readonly RequestActor Admin = new(1, "Admin");
    private static readonly RequestActor Seller = new(1, "Seller");
    private static readonly DateTime Now = new(DateTime.UtcNow.Ticks / TimeSpan.TicksPerSecond * TimeSpan.TicksPerSecond, DateTimeKind.Utc);
    private static readonly NoNotifications Notifications = new();
    private static int checks;
    private static string connection = "";
    private sealed record Fixture(int Store, int Order, int Line, decimal Net);
    private sealed record Snapshot(decimal Held, decimal Available, int Releases, int Entries, int Withdrawals);
    private static void Check(bool value, string name)
    {
        if (!value) throw new Exception(name);
        checks++; Console.WriteLine("PASS " + name);
    }
    private static V2DbContext Db(params IInterceptor[] interceptors) => new(new DbContextOptionsBuilder<V2DbContext>()
        .UseSqlServer(connection, sql => sql.CommandTimeout(20)).AddInterceptors(interceptors).Options);
    private static WalletService Wallet(V2DbContext db) => new(db, new SettlementService(Config));
    private static ViolationService Violations(V2DbContext db) => new(db, Notifications, Config);
    private static async Task Frozen(Func<Task> action)
    {
        try { await action(); throw new Exception("Frozen operation was accepted"); }
        catch (ApiException e) when (e.Status == 409 && e.Code == "STORE_PAYOUT_FROZEN") { }
    }
    private static async Task<Snapshot> Read(Fixture f)
    {
        await using var db = Db();
        var w = await db.ViCuaHang.SingleAsync(w => w.MaCuaHang == f.Store);
        return new(w.SoDuTamGiu, w.SoDuKhaDung,
            await db.SoCaiVi.CountAsync(l => l.MaDonHang == f.Order && l.LoaiBut == "GIAI_PHONG"),
            await db.SoCaiVi.CountAsync(l => l.MaCuaHang == f.Store),
            await db.RutTien.CountAsync(w => w.MaCuaHang == f.Store));
    }
    private static async Task<Fixture> Seed(int ageDays = 8, decimal available = 0, decimal gross = 500000)
    {
        await using var db = Db();
        await using var tx = await db.Database.BeginTransactionAsync();
        var store = new CuaHang { MaNguoiBan = 1, TenCuaHang = "Disposable wallet test", DiaChi = "Fixture only",
            MaSoThue = Guid.NewGuid().ToString("N")[..20], TrangThaiHoatDong = "ACTIVE", TrangThaiXetDuyet = "APPROVED" };
        db.Add(store); await db.SaveChangesAsync();
        var group = new NhomDonHang { MaNhomDonHang = Guid.NewGuid(), MaNguoiMua = 1 };
        db.Add(group);
        var order = new DonHang { MaCuaHang = store.MaCuaHang, MaNguoiMua = 1, MaNhomDonHang = group.MaNhomDonHang,
            TienHang = gross, TongTien = gross, LoaiNhanHang = "STORE_PICKUP", TrangThaiDonHang = "COMPLETED",
            TrangThaiThanhToan = "PAID", NgayDatHang = Now.AddDays(-ageDays), UpdatedAt = Now.AddDays(-ageDays) };
        db.Add(order); await db.SaveChangesAsync();
        var line = new ChiTietDonHang { MaDonHang = order.MaDonHang, MaLo = 1, TenSanPhamSnapshot = "Fixture",
            SoLuong = 2, DonGia = gross / 2, DonGiaGoc = gross / 2, ThanhTien = gross };
        db.Add(line);
        await Wallet(db).CreditCompleted(order, "MOMO", default);
        foreach (var l in db.SoCaiVi.Local) l.ThoiGian = Now.AddDays(-ageDays);
        var wallet = db.ViCuaHang.Local.Single();
        wallet.SoDuKhaDung = available;
        if (available > 0) db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = store.MaCuaHang, LoaiBut = "DIEU_CHINH", SoTien = available, GhiChu = "Isolated test opening balance" });
        await db.SaveChangesAsync(); await tx.CommitAsync();
        return new(store.MaCuaHang, order.MaDonHang, line.MaChiTietDonHang, gross * .95m);
    }
    private static async Task Lock(Fixture f, byte level = 3)
    {
        await using var db = Db();
        await Violations(db).Apply(Admin, f.Store, new ViolationApplyRequest(level, 7, "Test sanction"), default);
    }
    private static async Task Unlock(Fixture f)
    {
        await using var db = Db(); await Violations(db).Unlock(Admin, f.Store, default);
    }
    private static async Task Release(params IInterceptor[] interceptors)
    {
        await using var db = Db(interceptors); await Wallet(db).ReleaseEligible(Now, default);
    }
    private static async Task<int> Withdraw(Fixture f)
    {
        await using var db = Db();
        return (await Wallet(db).RequestWithdraw(Seller, new WithdrawRequest(200000, "TEST - NOT A BANK ACCOUNT", f.Store), default)).MaRutTien;
    }
    private static async Task Decide(int id, string state = "DA_CHI", params IInterceptor[] interceptors)
    {
        await using var db = Db(interceptors);
        await Wallet(db).DecideWithdraw(Admin, id, new WithdrawDecisionRequest(state, "No real transfer; fixture only"), default);
    }
    public static async Task Run()
    {
        var name = "StillGood_WalletFreezeTest_" + Guid.NewGuid().ToString("N");
        const string masterConnection = "Server=localhost;Database=master;Integrated Security=true;Encrypt=false;TrustServerCertificate=true;Connect Timeout=5";
        await using var master = new SqlConnection(masterConnection); await master.OpenAsync();
        await new SqlCommand($"CREATE DATABASE [{name}]", master).ExecuteNonQueryAsync();
        connection = new SqlConnectionStringBuilder(masterConnection) { InitialCatalog = name }.ConnectionString;
        try
        {
            await using (var db = Db())
            {
                await db.Database.EnsureCreatedAsync();
                // EF's Computed attribute omits the expression; mirror the production
                // formula in backend/database/DATABASE_SCHEMA_V2_EMPTY_DB.sql:365.
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE dbo.ChiTietDonHang DROP COLUMN ThanhTien; ALTER TABLE dbo.ChiTietDonHang ADD ThanhTien AS CONVERT(DECIMAL(18,2), DonGia * SoLuong) PERSISTED;");
            }
            PolicyRules();
            await WithdrawalDebitTiming();
            await ProductCreationSanctions();
            await ManualWarningNotifications();
            var active = await Seed(); await Release();
            var state = await Read(active);
            Check(state.Held == 0 && state.Available == active.Net && state.Releases == 1, "1 active eligible order releases exactly its net");
            await Release(); Check(await Read(active) == state, "release retry is idempotent");
            var rollback = await Seed(); var rollbackBefore = await Read(rollback);
            try { await Release(new RejectCommit()); throw new Exception("Expected fixture commit failure"); }
            catch (InvalidOperationException e) when (e.Message == "wallet-fixture-commit-failure") { }
            Check(await Read(rollback) == rollbackBefore, "failed commit rolls back both release ledger and both wallet balances");
            await Release(); Check((await Read(rollback)).Releases == 1, "worker retry after rollback releases once");
            var boundary = await Seed(7); await Release();
            Check((await Read(boundary)).Available == boundary.Net, "exact seven-day boundary is eligible");

            var locked = await Seed(available: 300000); await Lock(locked);
            var before = await Read(locked); await Release();
            Check(await Read(locked) == before, "2 locked mature order retains held and available balances and ledger");
            await Frozen(async () => { await Withdraw(locked); });
            Check(await Read(locked) == before, "3 withdrawal from locked available funds is rejected without writes");
            await using (var db = Db())
            {
                var response = JsonSerializer.SerializeToElement(await Wallet(db).Get(Seller, default, locked.Store));
                Check(response.GetProperty("payoutBlocked").GetBoolean() && response.GetProperty("soDuKhaDung").GetDecimal() == 300000,
                    "seller status exposes frozen state without zeroing actual balance");
            }

            var pending = await Seed(available: 300000); var id = await Withdraw(pending); await Lock(pending);
            before = await Read(pending);
            await Frozen(() => Decide(id)); await Frozen(() => Decide(id, "TU_CHOI"));
            await using (var db = Db()) Check((await db.RutTien.FindAsync(id))!.TrangThai == "CHO_DUYET", "4/5 existing withdrawal remains pending while frozen, including attempted admin decision");
            await using (var db = Db())
            {
                var rows = JsonSerializer.SerializeToElement(await Wallet(db).AdminWithdrawals(Admin, default),
                    new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });
                Check(rows.EnumerateArray().Single(r => r.GetProperty("w").GetProperty("maRutTien").GetInt32() == id)
                    .GetProperty("payoutBlocked").GetBoolean(), "admin list exposes the actual frozen state of existing pending withdrawal");
            }
            Check(await Read(pending) == before, "blocked payout preserves reservation and complete ledger");
            await Unlock(pending);
            await using (var db = Db()) Check((await db.RutTien.FindAsync(id))!.TrangThai == "CHO_DUYET", "unlock does not auto-pay pending withdrawals");
            await Decide(id);
            await using (var db = Db()) Check((await db.RutTien.FindAsync(id))!.TrangThai == "DA_CHI", "pending withdrawal can be rechecked and manually confirmed after unlock");
            before = await Read(pending);
            try { await Decide(id); throw new Exception("Duplicate payout accepted"); } catch (ApiException e) when (e.Status == 409) { }
            Check(await Read(pending) == before, "repeat payout cannot debit twice");

            var young = await Seed(6); await Lock(young);
            await Unlock(locked); await Unlock(young); await Release();
            Check((await Read(locked)).Available == 300000 + locked.Net && (await Read(young)).Held == young.Net,
                "6 unlock releases mature order without restarting hold, keeps young order held");
            await using (var db = Db())
            {
                var mature = await db.DonHang.FindAsync(locked.Order);
                Check(mature!.UpdatedAt == Now.AddDays(-8), "sanction/unlock does not change order completion timestamp");
            }

            var disputed = await Seed();
            await using (var db = Db()) { db.KhieuNai.Add(new KhieuNai { MaChiTietDonHang = disputed.Line, MaNguoiMua = 1, TrangThai = "RESOLVING", LoaiKhieuNai = "DAMAGED", Tang = 1 }); await db.SaveChangesAsync(); }
            before = await Read(disputed); await Release();
            Check(await Read(disputed) == before, "7 open complaint keeps mature money held");
            await using (var db = Db()) { await db.KhieuNai.Where(c => c.MaChiTietDonHang == disputed.Line).ExecuteUpdateAsync(s => s.SetProperty(c => c.TrangThai, "RESOLVED")); }
            await Release(); Check((await Read(disputed)).Available == disputed.Net, "resolved complaint permits later eligibility check");

            var concurrent = await Seed(); await Task.WhenAll(Release(), Release(), Release(), Release());
            state = await Read(concurrent);
            Check(state.Releases == 1 && state.Held == 0 && state.Available == concurrent.Net, "8 four independent worker contexts release only once");
            await RaceSanctionAgainstPayout();
            await RaceSanctionAgainstRelease();
            await RacePayoutBeforeSanction();
            await BuyerRefundWhileLocked();
            await PermanentAndExpiredLocks();
            Console.WriteLine($"Wallet freeze SQL integration: {checks} checks passed; no external payment clients registered.");
        }
        finally
        {
            SqlConnection.ClearAllPools();
            // Generated alphanumeric GUID name only; never accepts a database name from env/config.
            await new SqlCommand($"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}]", master).ExecuteNonQueryAsync();
        }
    }
    public static void PolicyRules()
    {
        Check(!StorePayoutPolicy.IsFrozen(new CuaHang { TrangThaiHoatDong = "INACTIVE" }), "ordinary inactive/unapproved store is not misclassified as a sanction");
        Check(!StorePayoutPolicy.IsFrozen(new CuaHang { TrangThaiHoatDong = "ACTIVE", MucViPham = 3 }), "explicit unlock works despite historical violation level");
        Check(StorePayoutPolicy.IsFrozen(new CuaHang { TrangThaiHoatDong = "INACTIVE", MucViPham = 4 }), "permanent sanction freezes unpaid money too");
        Check(StorePayoutPolicy.IsFrozen(new CuaHang { TrangThaiHoatDong = "INACTIVE", KhoaDen = Now.AddDays(-1) }), "expired deadline alone is not an executed unlock");
    }
    private sealed class PauseCommit : DbTransactionInterceptor
    {
        public TaskCompletionSource Reached { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource Continue { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int used;
        public override async ValueTask<InterceptionResult> TransactionCommittingAsync(DbTransaction transaction, TransactionEventData eventData,
            InterceptionResult result, CancellationToken cancellationToken = default)
        {
            if (Interlocked.Exchange(ref used, 1) == 0) { Reached.TrySetResult(); await Continue.Task.WaitAsync(TimeSpan.FromSeconds(10), cancellationToken); }
            return result;
        }
    }
    private sealed class RejectCommit : DbTransactionInterceptor
    {
        public override ValueTask<InterceptionResult> TransactionCommittingAsync(DbTransaction transaction, TransactionEventData eventData,
            InterceptionResult result, CancellationToken cancellationToken = default) => throw new InvalidOperationException("wallet-fixture-commit-failure");
    }
    private static async Task RaceSanctionAgainstPayout()
    {
        var fixture = await Seed(available: 300000); var id = await Withdraw(fixture);
        var pause = new PauseCommit();
        await using var sanctionDb = Db(pause);
        var sanction = Violations(sanctionDb).Apply(Admin, fixture.Store, new ViolationApplyRequest(3, 7, "Concurrent test"), default);
        await pause.Reached.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var payout = Frozen(() => Decide(id));
        try { await Task.Delay(100); Check(!payout.IsCompleted, "9 payout waits for in-flight sanction transaction"); }
        finally { pause.Continue.TrySetResult(); }
        await sanction; await payout;
        await using var db = Db(); Check((await db.RutTien.FindAsync(id))!.TrangThai == "CHO_DUYET", "9 after lock commits no payout can pass stale status");
    }
    private static async Task RaceSanctionAgainstRelease()
    {
        var fixture = await Seed(); var pause = new PauseCommit();
        await using var sanctionDb = Db(pause);
        var sanction = Violations(sanctionDb).Apply(Admin, fixture.Store, new ViolationApplyRequest(3, 7, "Concurrent test"), default);
        await pause.Reached.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var release = Release();
        try { await Task.Delay(100); Check(!release.IsCompleted, "worker cannot pass an in-flight store lock"); }
        finally { pause.Continue.TrySetResult(); }
        await sanction; await release;
        Check((await Read(fixture)).Releases == 0 && (await Read(fixture)).Held == fixture.Net, "worker rechecks committed sanction before any balance movement");
    }
    private static async Task RacePayoutBeforeSanction()
    {
        var fixture = await Seed(available: 300000); var id = await Withdraw(fixture); var pause = new PauseCommit();
        var payout = Decide(id, "DA_CHI", pause);
        await pause.Reached.Task.WaitAsync(TimeSpan.FromSeconds(10));
        var sanction = Lock(fixture);
        try { await Task.Delay(100); Check(!sanction.IsCompleted, "store lock waits if payout already owns the transaction lock"); }
        finally { pause.Continue.TrySetResult(); }
        await payout; await sanction;
        await using var db = Db();
        Check((await db.RutTien.FindAsync(id))!.TrangThai == "DA_CHI" && StorePayoutPolicy.IsFrozen((await db.CuaHang.FindAsync(fixture.Store))!),
            "payout committed before sanction is preserved, never rewritten or paid again");
    }
    private static async Task BuyerRefundWhileLocked()
    {
        var fixture = await Seed(gross: 1000000); await Lock(fixture);
        long refundId;
        int complaintId;
        await using (var db = Db())
        {
            var order = await db.DonHang.FindAsync(fixture.Order);
            var payment = new GiaoDichThanhToan { MaNhomDonHang = order!.MaNhomDonHang, PhuongThuc = "MOMO", TrangThai = "PAID", SoTien = 1000000 };
            db.Add(payment); await db.SaveChangesAsync();
            var complaint = new KhieuNai { MaChiTietDonHang = fixture.Line, MaNguoiMua = 1, TrangThai = "RESOLVING",
                LoaiKhieuNai = "DAMAGED", PhuongAnXuLy = "PARTIAL_REFUND", Tang = 1 };
            db.Add(complaint); await db.SaveChangesAsync(); complaintId = complaint.MaKhieuNai;
            var service = new RefundService(db, Wallet(db), new BuyerWalletService(db), Violations(db), Notifications);
            var refund = await service.Create(Admin, new RefundRequest(payment.MaGiaoDich, fixture.Line, complaintId, 1, 500000, "Fixture"), default);
            refundId = refund.MaHoanTien;
            Check(refund.TrangThai == "PENDING", "valid buyer refund can be created while seller store is locked");
        }
        await using (var db = Db())
        {
            var service = new RefundService(db, Wallet(db), new BuyerWalletService(db), Violations(db), Notifications);
            await service.Status(Admin, refundId, new RefundStatusRequest("SUCCEEDED"), default);
        }
        await using (var db = Db())
        {
            Check((await db.HoanTien.FindAsync(refundId))!.TrangThai == "SUCCEEDED" &&
                await db.SoCaiViNguoiMua.AnyAsync(l => l.MaHoanTien == refundId && l.SoTien == 500000),
                "10 real RefundService path credits buyer while seller store is locked");
        }
        Check((await Read(fixture)).Held == 475000, "partial refund reverses seller revenue and commission without destroying balance");
        await Unlock(fixture); await Release();
        Check((await Read(fixture)).Available == 0, "refund success alone does not bypass an unresolved complaint");
        await using (var db = Db()) await db.KhieuNai.Where(c => c.MaKhieuNai == complaintId).ExecuteUpdateAsync(s => s.SetProperty(c => c.TrangThai, "RESOLVED"));
        await Release();
        Check((await Read(fixture)).Available == 475000 && (await Read(fixture)).Held == 0,
            "after unlock release subtracts legacy refund-linked ledger entries and pays only actual remainder");
    }
    private static async Task PermanentAndExpiredLocks()
    {
        var permanent = await Seed(); await Lock(permanent, 4); await Release();
        Check((await Read(permanent)).Releases == 0, "permanent sanction also blocks release");
        var expired = await Seed(); await Lock(expired);
        await using (var db = Db()) await db.CuaHang.Where(s => s.MaCuaHang == expired.Store).ExecuteUpdateAsync(s => s.SetProperty(c => c.KhoaDen, Now.AddMinutes(-1)));
        await Release(); Check((await Read(expired)).Releases == 0, "past KhoaDen still blocks until unlock operation executes");
        await using (var db = Db()) await Violations(db).AutoUnlockExpired(Now, default);
        await Release(); Check((await Read(expired)).Available == expired.Net && (await Read(permanent)).Releases == 0,
            "auto-unlock enables eligible release and leaves permanent sanction untouched");
    }
    private static async Task WithdrawalDebitTiming()
    {
        var f = await Seed(available: 300000);
        var before = await Read(f);
        var id = await Withdraw(f);
        var pending = await Read(f);
        Check(pending.Available == before.Available && pending.Entries == before.Entries,
            "submitting withdrawal leaves available balance and ledger unchanged");
        await Decide(id, "TU_CHOI");
        Check((await Read(f)).Available == before.Available && (await Read(f)).Entries == before.Entries,
            "rejecting new request does not credit unreserved funds");
        id = await Withdraw(f);
        await Decide(id);
        Check((await Read(f)).Available == 100000 && (await Read(f)).Entries == before.Entries + 1,
            "confirming payout debits available balance and ledger exactly once");
        try { await Decide(id); throw new Exception("Repeated decision accepted"); }
        catch (ApiException e) when (e.Status == 409) { }
        Check((await Read(f)).Available == 100000, "repeated payout cannot debit twice");

        var shortfall = await Seed(available: 300000);
        id = await Withdraw(shortfall);
        await using (var db = Db())
        {
            await db.ViCuaHang.Where(w => w.MaCuaHang == shortfall.Store).ExecuteUpdateAsync(s => s.SetProperty(w => w.SoDuKhaDung, 100000));
        }
        before = await Read(shortfall);
        try { await Decide(id); throw new Exception("Insufficient payout accepted"); }
        catch (ApiException e) when (e.Status == 409) { }
        Check(await Read(shortfall) == before, "approval rechecks funds and leaves insufficient request pending");
        await Decide(id, "TU_CHOI");
        Check((await Read(shortfall)).Available == 100000, "rejection remains possible with insufficient funds");

        foreach (var (decision, migrate) in new[] { ("DA_CHI", false), ("TU_CHOI", false), ("DA_CHI", true), ("TU_CHOI", true) })
        {
            var legacy = await Seed(available: 300000);
            id = await Withdraw(legacy);
            await using (var db = Db())
            {
                db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = legacy.Store, LoaiBut = "RUT_TIEN", SoTien = -200000, MaRutTien = id });
                var w = await db.ViCuaHang.FindAsync(legacy.Store); w!.SoDuKhaDung -= 200000;
                await db.SaveChangesAsync();
            }
            if (migrate)
            {
                var sql = await File.ReadAllTextAsync(Path.GetFullPath(Path.Combine(AppContext.BaseDirectory,
                    "../../../../api-v2/migrations/20261118_withdrawal_debit_on_approval.sql")));
                await using var db = Db();
                await db.Database.ExecuteSqlRawAsync(sql);
                Check((await Read(legacy)).Available == 300000, "migration restores pending reservation");
                await db.Database.ExecuteSqlRawAsync(sql);
                Check((await Read(legacy)).Available == 300000, "migration retry does not restore twice");
            }
            await Decide(id, decision);
            Check((await Read(legacy)).Available == (decision == "DA_CHI" ? 100000 : 300000),
                "legacy reservation reconciles correctly for " + decision + (migrate ? " after migration" : " before migration"));
        }
        var rollback = await Seed(available: 300000);
        id = await Withdraw(rollback); before = await Read(rollback);
        try { await Decide(id, "DA_CHI", new RejectCommit()); throw new Exception("Expected commit failure"); }
        catch (InvalidOperationException e) when (e.Message == "wallet-fixture-commit-failure") { }
        Check(await Read(rollback) == before, "failed payout rolls back status balance and ledger together");
    }

    private static async Task ProductCreationSanctions()
    {
        var fixture = await Seed();
        int category;
        await using (var db = Db())
        {
            var c = new DanhMuc { TenDanhMuc = "Isolated product policy", TrangThai = true };
            db.Add(c); await db.SaveChangesAsync(); category = c.MaDanhMuc;
        }
        async Task<int> Create(int seller = 1)
        {
            await using var db = Db();
            return (await new ProductService(db, new OwnershipService(db)).SaveProduct(null, seller,
                new ProductRequest(category, fixture.Store, "Isolated product", "hộp", 10000), default)).MaSanPham;
        }
        async Task Blocked()
        {
            await using var db = Db();
            var before = await db.SanPham.CountAsync(p => p.MaCuaHang == fixture.Store);
            try { await Create(); throw new Exception("Locked store created product"); }
            catch (ApiException e) when (e.Status == 409 && e.Code == "STORE_PRODUCT_CREATION_BLOCKED") { }
            Check(await db.SanPham.CountAsync(p => p.MaCuaHang == fixture.Store) == before,
                "sanction blocks product creation without inserting a product");
        }
        Check(await Create() > 0, "active store can create product");
        await Lock(fixture); await Blocked();
        await using (var db = Db()) await db.CuaHang.Where(s => s.MaCuaHang == fixture.Store)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.KhoaDen, Now.AddMinutes(-1)));
        await Blocked();
        await Unlock(fixture);
        Check(await Create() > 0, "explicit unlock restores product creation despite historic violation level");
        await Lock(fixture, 4); await Blocked();
        try { await Create(999999); throw new Exception("Non-owner created product"); }
        catch (ApiException e) when (e.Status == 404) { Check(true, "ownership remains required before product creation"); }
    }

    private static async Task ManualWarningNotifications()
    {
        var fixture = await Seed();
        Notifications.Sent.Clear();
        await using (var db = Db()) await Violations(db).Apply(Admin, fixture.Store,
            new ViolationApplyRequest(1, null, "Cần cải thiện chất lượng sản phẩm"), default);
        var notice = Notifications.Sent.Single();
        await using (var db = Db())
        {
            var store = await db.CuaHang.FindAsync(fixture.Store);
            Check(store!.MucViPham == 1 && notice.Role == NotificationRouting.Seller && notice.Id == store.MaNguoiBan
                && notice.Type == NotificationEvents.CuaHangCanhBao, "manual warning notifies owning seller after successful save");
        }
        var payload = System.Text.Json.Nodes.JsonNode.Parse(JsonSerializer.Serialize(notice.Data))!.AsObject();
        var (title, body, _) = NotificationEvents.Build(notice.Type, payload);
        Check(title.Contains("Disposable wallet test") && body.Contains("Cần cải thiện chất lượng sản phẩm")
            && !body.Contains("khiếu nại"), "manual warning includes store and reason without invented complaint counts");
        var auto = NotificationEvents.Build(NotificationEvents.CuaHangCanhBao,
            new System.Text.Json.Nodes.JsonObject { ["soLan"] = 3, ["ngay"] = 30, ["nguong"] = 6, ["soNgayKhoa"] = 7 });
        Check(auto.Item2.Contains("3") && auto.Item2.Contains("30") && auto.Item2.Contains("6"), "automatic warning retains complaint thresholds");
        Notifications.Sent.Clear();
        await using (var db = Db(new RejectCommit()))
        {
            try { await Violations(db).Apply(Admin, fixture.Store, new ViolationApplyRequest(1, null, "Must rollback"), default); throw new Exception("Expected rollback"); }
            catch (InvalidOperationException e) when (e.Message == "wallet-fixture-commit-failure") { }
        }
        Check(Notifications.Sent.Count == 0, "failed sanction commit sends no warning");
        await using (var db = Db())
        {
            try { await Violations(db).Apply(Admin, fixture.Store, new ViolationApplyRequest(2, null, null), default); throw new Exception("Retired level accepted"); }
            catch (ApiException e) when (e.Status == 400) { }
            Check((await db.CuaHang.FindAsync(fixture.Store))!.MucViPham == 1 && Notifications.Sent.Count == 0,
                "retired restriction level is rejected without writes or notifications");
        }
        Check(ViolationRules.ProposedLevel(0, 3, 6, 2, true) == 1 && ViolationRules.ProposedLevel(6, 3, 6, 2, true) == 3,
            "legacy restriction displays warning and still escalates to lock");
    }

    private sealed class NoNotifications : INotificationService
    {
        public List<(string Role, int Id, string Type, object Data)> Sent { get; } = [];
        public void SendNotification(string role, int id, string type, object data) => Sent.Add((role, id, type, data));
        public Task<object> Overview(RequestActor actor, CancellationToken ct) => throw new NotSupportedException();
        public Task<object> History(RequestActor actor, string category, int page, int size, CancellationToken ct) => throw new NotSupportedException();
        public Task MarkCategoryRead(RequestActor actor, string category, CancellationToken ct) => throw new NotSupportedException();
        public Task<object> List(RequestActor actor, bool unread, int limit, CancellationToken ct) => throw new NotSupportedException();
        public Task MarkRead(RequestActor actor, long id, CancellationToken ct) => throw new NotSupportedException();
        public Task MarkAllRead(RequestActor actor, CancellationToken ct) => throw new NotSupportedException();
    }
}
