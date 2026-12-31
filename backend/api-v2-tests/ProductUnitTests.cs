using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using StillGood.Configuration;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.DTOs.Products;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;

internal static class ProductUnitTests
{
    public static async Task AuditDevelopment()
    {
        var root = Path.GetFullPath("backend/api-v2");
        var config = new ConfigurationBuilder().SetBasePath(root).AddJsonFile("appsettings.json", true)
            .AddJsonFile("appsettings.Development.json", true).AddUserSecrets("StillGood.Api.V2.Local")
            .AddLocalDotEnv(Path.Combine(root, ".env")).AddLocalDotEnv(Path.Combine(root, ".env.Development"))
            .AddEnvironmentVariables().Build();
        var target = new SqlConnectionStringBuilder(config.GetConnectionString("DefaultConnection")) { ApplicationIntent = ApplicationIntent.ReadOnly };
        // Exactly two fixed SELECTs, no application services or write operations.
        await using var sql = new SqlConnection(target.ConnectionString); await sql.OpenAsync();
        await using var command = new SqlCommand("SELECT DonViTinh, COUNT(*) FROM dbo.SanPham GROUP BY DonViTinh; SELECT DonViTinh, COUNT(*) FROM dbo.LoSanPham GROUP BY DonViTinh", sql);
        await using var reader = await command.ExecuteReaderAsync();
        foreach (var label in new[] { "Products", "Lots" })
        {
            Console.WriteLine(label);
            while (await reader.ReadAsync()) Console.WriteLine($"{reader.GetString(0)}: {reader.GetInt32(1)}");
            await reader.NextResultAsync();
        }
    }
    private static void Check(bool value, string name) { if (!value) throw new Exception(name); Console.WriteLine("PASS " + name); }
    private static void Reject(Action action)
    {
        try { action(); throw new Exception("Unlisted unit accepted"); }
        catch (ApiException e) when (e.Status == 400) { }
    }
    public static void Rules()
    {
        Check(ProductUnits.All.Distinct().Count() == ProductUnits.All.Count, "shared units have no duplicates");
        foreach (var unit in ProductUnits.All) Check(ProductUnits.Validate(unit) == unit, "allowed unit " + unit);
        foreach (var unit in new string?[] { null, "", "   ", "hop", "new-unit", "<script>" }) Reject(() => ProductUnits.Validate(unit));
        Check(ProductUnits.Validate(" KG ") == "kg", "canonical trim/case normalization");
        Check(ProductUnits.Validate("hop", "hop") == "hop", "unchanged legacy unit survives editing");
        Reject(() => ProductUnits.Validate("hop", "kg"));
        Check(ProductUnits.Validate("hộp", "hop") == "hộp", "legacy product may explicitly select a standard unit");
    }
    public static async Task Local()
    {
        Rules();
        const string masterConnection = "Server=localhost;Database=master;Integrated Security=true;Encrypt=false;TrustServerCertificate=true;Connect Timeout=5";
        var name = "StillGood_ProductUnitTest_" + Guid.NewGuid().ToString("N");
        await using var master = new SqlConnection(masterConnection); await master.OpenAsync();
        await new SqlCommand($"CREATE DATABASE [{name}]", master).ExecuteNonQueryAsync();
        var connection = new SqlConnectionStringBuilder(masterConnection) { InitialCatalog = name }.ConnectionString;
        var options = new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(connection).Options;
        try
        {
            await using var db = new V2DbContext(options); await db.Database.EnsureCreatedAsync();
            var store = new CuaHang { MaNguoiBan = 11, TenCuaHang = "Fixture", DiaChi = "Fixture", MaSoThue = "unit-fixture", TrangThaiHoatDong = "ACTIVE", TrangThaiXetDuyet = "APPROVED" };
            var category = new DanhMuc { TenDanhMuc = "Fixture", TrangThai = true };
            db.AddRange(store, category); await db.SaveChangesAsync();
            var service = new ProductService(db, new OwnershipService(db));
            var input = new ProductRequest(category.MaDanhMuc, store.MaCuaHang, "Fixture", "gói", 100000);
            var product = await service.SaveProduct(null, 11, input, default);
            Check(product.DonViTinh == "gói", "real create service stores valid catalog unit");
            async Task Rejected(ProductRequest request, int? id)
            {
                try { await service.SaveProduct(id, 11, request, default); throw new Exception("Invalid service unit accepted"); }
                catch (ApiException e) when (e.Status == 400) { }
            }
            var count = await db.SanPham.CountAsync();
            await Rejected(input with { DonViTinh = "new-unit" }, null);
            await Rejected(input with { DonViTinh = "" }, null);
            Check(await db.SanPham.CountAsync() == count, "invalid/missing units cannot create products through API service");
            await Rejected(input with { DonViTinh = "new-unit" }, product.MaSanPham);
            await db.Entry(product).ReloadAsync();
            Check(product.DonViTinh == "gói" && product.GiaGoc == 100000, "invalid edit preserves stored product and price");
            await service.SaveProduct(product.MaSanPham, 11, input with { DonViTinh = "kg" }, default);
            Check(product.DonViTinh == "kg", "edit can select another catalog unit");
            // Simulate pre-existing free-text data, only in this disposable database.
            product.DonViTinh = "hop"; await db.SaveChangesAsync();
            await service.SaveProduct(product.MaSanPham, 11, input with { DonViTinh = "hop", TenSanPham = "Edited legacy" }, default);
            Check(product.DonViTinh == "hop" && product.TenSanPham == "Edited legacy", "legacy record remains editable without forced conversion");
            await Rejected(input with { DonViTinh = "hop" }, null);
            var lot = new LoSanPham { MaSanPham = product.MaSanPham, DonViTinh = "hop", MaLoCuaNguoiBan = "OLD", SoLuongTon = 8, SoLuongNhap = 10,
                NgayNhap = DateTime.UtcNow.AddDays(-2), HanSuDung = DateTime.UtcNow.AddDays(10), TrangThai = "ACTIVE", TuDongDieuChinhGia = true };
            db.Add(lot); await db.SaveChangesAsync();
            await service.SaveProduct(product.MaSanPham, 11, input with { DonViTinh = "hop", TenSanPham = "Edited with lot" }, default);
            await db.Entry(lot).ReloadAsync();
            Check(lot.DonViTinh == "hop" && lot.SoLuongTon == 8 && lot.TuDongDieuChinhGia, "editing legacy product leaves lot unit, stock and pricing mode unchanged");
            Check(await db.DonHang.CountAsync() == 0 && await db.SoCaiVi.CountAsync() == 0, "unit workflow creates no orders or financial records");
        }
        finally
        {
            SqlConnection.ClearAllPools();
            await new SqlCommand($"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}]", master).ExecuteNonQueryAsync();
        }
    }
}
