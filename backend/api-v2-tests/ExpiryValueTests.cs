using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Domain.Pricing;
using StillGood.Api.V2.Domain.Promotions;
using StillGood.Api.V2.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.DTOs.Lots;
internal static class ExpiryValueTests
{
    public static async Task ApplyConfiguredMigration()
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection") ?? throw new Exception("Database configuration required.");
        await using var sql = new SqlConnection(connection);
        await sql.OpenAsync();
        await new SqlCommand("SELECT MaLo,HanSuDung INTO #BeforeHsd FROM dbo.LoSanPham", sql).ExecuteNonQueryAsync();
        await new SqlCommand(await File.ReadAllTextAsync("backend/database/migrations/20261113_lot_expiry_metadata.sql"), sql).ExecuteNonQueryAsync();
        var changes = (int)(await new SqlCommand("SELECT COUNT(*) FROM #BeforeHsd b LEFT JOIN dbo.LoSanPham l ON l.MaLo=b.MaLo WHERE l.MaLo IS NULL OR l.HanSuDung<>b.HanSuDung", sql).ExecuteScalarAsync())!;
        if (changes != 0) throw new Exception("Concurrent change detected: legacy HSD verification failed.");
        Console.WriteLine("Expiry metadata migration applied; every pre-existing HSD remains unchanged. DATE_ONLY creation stays disabled.");
    }

    public static async Task Local(DbContextOptions<V2DbContext> options)
    {
        await using var db = new V2DbContext(options);
        var product = await db.SanPham.FirstAsync();
        var seller = await db.CuaHang.Where(x => x.MaCuaHang == product.MaCuaHang).Select(x => x.MaNguoiBan).SingleAsync();
        var now = DateTime.UtcNow;
        var expiry = new DateTime(now.AddDays(30).Ticks / TimeSpan.TicksPerSecond * TimeSpan.TicksPerSecond, DateTimeKind.Utc);
        var service = new LotService(db, new OwnershipService(db));
        var request = new LotRequest(product.MaSanPham, "B1-TEST-INSTANT", product.DonViTinh, now, expiry, 2, 10, 30,
            LoaiHanSuDung: "DATE_TIME", HanSuDungThoiDiem: expiry.ToString("O"));
        var created = await service.CreateLot(seller, request, default);
        db.ChangeTracker.Clear();
        var read = await db.LoSanPham.SingleAsync(x => x.MaLo == created.MaLo);
        if (read.LoaiHanSuDung != "DATE_TIME" || read.HanSuDung != expiry) throw new Exception("DATE_TIME SQL roundtrip failed");
        var approved = ExpiryValue.Resolve(product.MaSanPham, default, "DATE_ONLY", new DateOnly(2030, 11, 14), null,
            new LabelExpiryPolicy(product.MaSanPham, "TEST_FIXTURE_ONLY", true));
        read.LoaiHanSuDung = approved.Kind; read.NgayHanSuDungTrenNhan = approved.LabelDate;
        read.MaChinhSachHanSuDung = approved.PolicyCode; read.HanSuDung = approved.CutoffUtc;
        await db.SaveChangesAsync(); db.ChangeTracker.Clear();
        read = await db.LoSanPham.SingleAsync(x => x.MaLo == created.MaLo);
        if (read.HanSuDung != approved.CutoffUtc || ExpiryValue.BusinessDate(read) != approved.LabelDate) throw new Exception("DATE_ONLY SQL roundtrip failed");
        try { await service.CreateLot(seller, request with { LoaiHanSuDung = "DATE_ONLY", HanSuDungThoiDiem = null, NgayHanSuDungTrenNhan = new DateOnly(2030, 11, 14) }, default); throw new Exception("Unapproved DATE_ONLY service request accepted"); }
        catch (StillGood.Api.V2.Exceptions.ApiException) { Console.WriteLine("PASS service rejects DATE_ONLY without server policy"); }
        Console.WriteLine("PASS explicit instant and approved fixture label metadata SQL roundtrip");
    }

    public static void Run()
    {
        static void Check(bool ok, string name) { if (!ok) throw new Exception(name); Console.WriteLine("PASS " + name); }
        var policy = new LabelExpiryPolicy(1, "TEST_ONLY_LABEL_DAY_V1", true);
        var value = ExpiryValue.Resolve(1, default, "DATE_ONLY", new DateOnly(2026, 11, 14), null, policy);
        Check(value.CutoffUtc == new DateTime(2026, 11, 14, 17, 0, 0, DateTimeKind.Utc), "label date exclusive next Vietnam midnight");
        var lot = new LoSanPham { HanSuDung = value.CutoffUtc, LoaiHanSuDung = value.Kind, NgayHanSuDungTrenNhan = value.LabelDate, MaChinhSachHanSuDung = value.PolicyCode, TrangThai = "ACTIVE", SoLuongTon = 3, NgayNhap = new DateTime(2026, 11, 1) };
        Check(Pricing.Sellable(lot, value.CutoffUtc.AddSeconds(-1)) && !Pricing.Sellable(lot, value.CutoffUtc), "exact exclusive expiry sellability");
        Check(ExpiryValue.BusinessDate(lot) == new DateOnly(2026, 11, 14), "business expiry date is label day, not next day");
        Check(ExpiryRules.ExpiresToday(lot, value.CutoffUtc.AddHours(-1)), "expires today differs from exclusive cutoff date");
        Check(VoucherExpiryScope.Matches("TODAY", lot.HanSuDung, value.CutoffUtc.AddHours(-1), ExpiryValue.BusinessDate(lot)), "TODAY voucher honors label date");
        Check(!VoucherExpiryScope.Matches("TODAY", lot.HanSuDung, value.CutoffUtc, ExpiryValue.BusinessDate(lot)), "voucher rejects exact expiry");
        foreach (var date in new[] { new DateOnly(2026, 12, 31), new DateOnly(2028, 2, 29), new DateOnly(2026, 4, 30) })
            Check(ExpiryValue.Resolve(1, default, "DATE_ONLY", date, null, policy).CutoffUtc.AddHours(7).Date == date.AddDays(1).ToDateTime(TimeOnly.MinValue), "calendar boundary " + date);
        Check(ExpiryValue.Resolve(1, default, "DATE_TIME", null, "2026-11-14T00:15:00+07:00").CutoffUtc == new DateTime(2026, 11, 13, 17, 15, 0, DateTimeKind.Utc), "explicit time crosses UTC day correctly");
        var legacy = new DateTime(2026, 11, 14, 0, 0, 0, DateTimeKind.Utc);
        Check(ExpiryValue.Resolve(1, legacy, null, null, null).CutoffUtc == legacy, "legacy instant unchanged");
        var product = new SanPham { GiaGoc = 10000 };
        var old = new LoSanPham { HanSuDung = lot.HanSuDung, NgayNhap = lot.NgayNhap, PhanTramGiamToiThieu = 10, PhanTramGiamToiDa = 60, TuDongDieuChinhGia = true };
        lot.PhanTramGiamToiThieu = 10; lot.PhanTramGiamToiDa = 60; lot.TuDongDieuChinhGia = true;
        Check(Pricing.Calculate(product, old, legacy) == Pricing.Calculate(product, lot, legacy), "metadata does not change price algorithm");
        foreach (var action in new Action[] {
            () => ExpiryValue.Resolve(1, default, "DATE_ONLY", new DateOnly(2026, 11, 14), null),
            () => ExpiryValue.Resolve(2, default, "DATE_ONLY", new DateOnly(2026, 11, 14), null, policy),
            () => ExpiryValue.Resolve(1, default, "DATE_TIME", null, "2026-11-14T12:00:00"),
            () => ExpiryValue.Resolve(1, default, "DATE_TIME", null, "2026-11-14"),
            () => ExpiryValue.Resolve(1, default, "UNKNOWN", null, null) })
        {
            try { action(); throw new Exception("Invalid expiry accepted"); }
            catch (StillGood.Api.V2.Exceptions.ApiException) { Console.WriteLine("PASS missing/untrusted policy or ambiguous time rejected"); }
        }
    }
}
