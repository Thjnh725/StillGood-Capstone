using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain.Promotions;
using StillGood.Api.V2.DTOs.Vouchers;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class VoucherExpiryTests
{
    static void Check(bool ok, string label) { if (!ok) throw new Exception(label); Console.WriteLine("PASS " + label); }
    public static void Rules()
    {
        var now = new DateTime(2026, 11, 13, 16, 59, 59, DateTimeKind.Utc);
        foreach (var (expiry, group) in new[] {
            (now.AddMilliseconds(500), "TODAY"), (now.AddSeconds(1), "DAY1_3"),
            (now.AddDays(3), "DAY1_3"), (now.AddDays(3).AddSeconds(1), "DAY4_7"),
            (now.AddDays(7), "DAY4_7"), (now.AddDays(7).AddSeconds(1), "DAY8_14"),
            (now.AddDays(14), "DAY8_14") })
            Check(VoucherExpiryScope.Matches(group, expiry, now), "voucher calendar boundary " + group + " " + expiry.ToString("O"));
        Check(!VoucherExpiryScope.Matches("TODAY,DAY1_3,DAY4_7,DAY8_14", now, now), "exact expiry excluded from restricted voucher");
        Check(!VoucherExpiryScope.Matches("DAY8_14", now.AddDays(14).AddSeconds(1), now), "day 15 excluded");
        Check(VoucherExpiryScope.Matches(null, now.AddDays(90), now), "legacy unrestricted vouchers unchanged");
        Check(VoucherExpiryScope.Normalize(["DAY4_7", "TODAY", "TODAY"]) == "TODAY,DAY4_7", "canonical voucher group storage");
        try { VoucherExpiryScope.Normalize(["EXPIRED"]); throw new Exception("Invalid group accepted"); }
        catch (StillGood.Api.V2.Exceptions.ApiException) { Console.WriteLine("PASS expired/unknown voucher group rejected"); }
    }

    public static async Task ApplyConfiguredMigration()
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
            ?? throw new InvalidOperationException("Configured database connection is required.");
        await using var sql = new SqlConnection(connection);
        await sql.OpenAsync();
        var command = new SqlCommand(await File.ReadAllTextAsync("backend/database/migrations/20261113_voucher_expiry_groups.sql"), sql);
        await command.ExecuteNonQueryAsync();
        Console.WriteLine("Applied optional voucher expiry column. Existing vouchers remain unrestricted.");
    }

    // Disposable localhost database supplied by InventoryExpiryTests; never appsettings/Azure.
    public static async Task Local(DbContextOptions<V2DbContext> options)
    {
        await using var db = new V2DbContext(options);
        var near = await db.LoSanPham.SingleAsync(x => x.MaLo == 1);
        var far = await db.LoSanPham.FirstAsync(x => x.MaSanPham == near.MaSanPham && x.MaLo != near.MaLo);
        var product = await db.SanPham.AsNoTracking().SingleAsync(x => x.MaSanPham == near.MaSanPham);
        var store = product.MaCuaHang;
        near.HanSuDung = DateTime.UtcNow.AddDays(2); far.HanSuDung = DateTime.UtcNow.AddDays(40);
        near.TuDongDieuChinhGia = far.TuDongDieuChinhGia = false;
        near.GiaBanThuCong = far.GiaBanThuCong = product.GiaGoc;
        near.TrangThai = far.TrangThai = "ACTIVE";
        near.SoLuongTon = far.SoLuongTon = 10;
        var buyer = await db.NguoiMua.Select(x => x.MaNguoiMua).FirstAsync();
        var cart = await db.GioHang.SingleOrDefaultAsync(x => x.MaNguoiMua == buyer);
        if (cart == null) { cart = new GioHang { MaNguoiMua = buyer }; db.Add(cart); await db.SaveChangesAsync(); }
        await db.ChiTietGioHang.Where(x => x.MaGioHang == cart.MaGioHang).ExecuteDeleteAsync();
        db.ChiTietGioHang.AddRange(new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = near.MaLo, SoLuong = 1, DonGiaTaiThoiDiemThem = product.GiaGoc },
            new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = far.MaLo, SoLuong = 1, DonGiaTaiThoiDiemThem = product.GiaGoc });
        KhuyenMai Code(string code, string? groups, string scope = "CUA_HANG") => new() {
            Ma = code, NhomHanSuDung = groups, PhamVi = scope, MaCuaHang = scope == "CUA_HANG" ? store : null,
            LoaiGiam = "PHAN_TRAM", GiaTri = 10, DonToiThieu = 1, MoiNguoiToiDa = 100,
            HieuLucTu = DateTime.UtcNow.AddDays(-1), HieuLucDen = DateTime.UtcNow.AddDays(5), TrangThai = "ACTIVE",
            NguonTaiTro = scope == "CUA_HANG" ? "SELLER" : "PLATFORM", TyLeNguoiBanChiu = scope == "CUA_HANG" ? 100 : 0,
            MaNguoiTaoLoai = scope == "CUA_HANG" ? "SELLER" : "ADMIN", MaNguoiTao = 1 };
        var onlyNear = Code("TESTDATE10", "DAY1_3");
        db.AddRange(onlyNear, Code("TESTALL10", null), Code("TESTPLATFORM10", null, "SAN"));
        await db.SaveChangesAsync();
        var service = new VoucherService(db, null!);
        var actor = new RequestActor(buyer, "Buyer");
        var ids = new List<int> { near.MaLo, far.MaLo };
        var discount = decimal.Round(product.GiaGoc / 10, 0, MidpointRounding.AwayFromZero);
        var preview = await service.Preview(actor, new VoucherPreviewRequest("TESTDATE10", ids), default);
        Check(preview.HopLe && preview.SoTienGiam == discount, "mixed cart discount applies only to matching near-expiry value");
        var noMatch = await service.Preview(actor, new VoucherPreviewRequest("TESTDATE10", [far.MaLo]), default);
        Check(!noMatch.HopLe && noMatch.SoTienGiam == 0, "unmatched lots cannot use expiry voucher");
        var legacy = await service.Preview(actor, new VoucherPreviewRequest("TESTALL10", ids), default);
        Check(legacy.HopLe && legacy.SoTienGiam == decimal.Round(product.GiaGoc * 2 / 10, 0, MidpointRounding.AwayFromZero), "unrestricted code still uses all store lines");
        onlyNear.DonToiThieu = product.GiaGoc + 1;
        await db.SaveChangesAsync();
        Check(!(await service.Preview(actor, new VoucherPreviewRequest("TESTDATE10", ids), default)).HopLe, "minimum subtotal excludes nonmatching products");
        onlyNear.DonToiThieu = 1; await db.SaveChangesAsync();
        var stack = (VoucherStackPreviewResponse)await service.PreviewStack(actor,
            new VoucherStackPreviewRequest(ids, [new StoreVoucherCode(store, "TESTDATE10")], "TESTPLATFORM10"), default);
        Check(stack.TongGiam == discount + decimal.Round((product.GiaGoc * 2 - discount) / 10, 0, MidpointRounding.AwayFromZero), "platform stacking uses remainder after eligible shop discount");
        var reservation = await service.Reserve(buyer, "TESTDATE10", [(near.MaLo, store, product.GiaGoc), (far.MaLo, store, product.GiaGoc)], default, store);
        Check(reservation!.EligibleLotIds!.SetEquals([near.MaLo]), "checkout allocation receives exact eligible lot snapshot");
        near.HanSuDung = DateTime.UtcNow.AddSeconds(-1); await db.SaveChangesAsync();
        Check(!(await service.Preview(actor, new VoucherPreviewRequest("TESTDATE10", ids), default)).HopLe, "current expiry is rechecked rather than trusting previous preview");
    }
}
