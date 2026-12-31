using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Lots;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class LotManagementTests
{
    private static void Check(bool value, string name)
    {
        if (!value) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }

    // Called only by the existing disposable localhost database suite.
    public static async Task Local(DbContextOptions<V2DbContext> options)
    {
        await using var db = new V2DbContext(options);
        var lot = await db.LoSanPham.AsNoTracking().FirstAsync(x => x.MaLo == 1);
        var product = await db.SanPham.AsNoTracking().SingleAsync(x => x.MaSanPham == lot.MaSanPham);
        var owner = await db.CuaHang.Where(x => x.MaCuaHang == product.MaCuaHang).Select(x => x.MaNguoiBan).SingleAsync();
        var actor = new RequestActor(owner, "Seller");
        var alertsBefore = await db.CanhBaoHanSuDung.CountAsync();
        var stockBefore = (lot.SoLuongTon, lot.SoLuongNhap, lot.NgaySanXuat, lot.HanSuDung);
        var service = new LotService(db, new OwnershipService(db));
        var location = JsonSerializer.SerializeToElement(await service.Location(actor, lot.MaLo, default), new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Check(location.GetProperty("maLo").GetInt32() == lot.MaLo && location.GetProperty("maCuaHang").GetInt32() == product.MaCuaHang,
            "lot link resolves exact owned lot and store");
        foreach (var (target, seller) in new[] { (lot.MaLo, int.MaxValue), (int.MaxValue, owner) })
        {
            try { await service.Location(new RequestActor(seller, "Seller"), target, default); throw new Exception("Unauthorized locator accepted"); }
            catch (ApiException e) when (e.Status == 404) { Console.WriteLine("PASS locator hides missing/foreign lot"); }
        }
        Check(await db.CanhBaoHanSuDung.CountAsync() == alertsBefore, "read-only locator preserves alert history");
        var afterRead = await db.LoSanPham.AsNoTracking().SingleAsync(x => x.MaLo == lot.MaLo);
        Check((afterRead.SoLuongTon, afterRead.SoLuongNhap, afterRead.NgaySanXuat, afterRead.HanSuDung) == stockBefore,
            "read-only locator preserves lot data");

        // Fixture changes only inside the disposable test DB. No appsettings/Azure connection is read.
        await db.LoSanPham.Where(x => x.MaLo == lot.MaLo).ExecuteUpdateAsync(s => s.SetProperty(x => x.TrangThai, "ACTIVE")
            .SetProperty(x => x.HanSuDung, DateTime.UtcNow.AddDays(2)));
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        foreach (var body in new[] {
            "{\"tuDong\":false,\"giaBan\":0,\"phanTramGiam\":null,\"lyDo\":\"fixture\"}",
            "{\"tuDong\":false,\"giaBan\":null,\"phanTramGiam\":15,\"lyDo\":\"fixture\"}",
            "{\"tuDong\":true,\"giaBan\":null,\"phanTramGiam\":null,\"lyDo\":\"fixture\"}" })
        {
            // Avoid the intentional 1s anti-repricing throttle between fixture operations.
            await db.LichSuGia.Where(x => x.MaLo == lot.MaLo && x.ThoiDiemKetThuc == null)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.ThoiDiemBatDau, DateTime.UtcNow.AddSeconds(-2)));
            db.ChangeTracker.Clear();
            var request = JsonSerializer.Deserialize<PriceRequest>(body, json)!;
            var price = await service.SetPrice(lot.MaLo, owner, request, default);
            var persisted = await db.LoSanPham.AsNoTracking().SingleAsync(x => x.MaLo == lot.MaLo);
            Check(persisted.TuDongDieuChinhGia == request.TuDong && persisted.GiaBanThuCong == request.GiaBan
                && persisted.PhanTramGiamThuCong == request.PhanTramGiam, "web DTO updates requested pricing mode");
            Check(persisted.SoLuongTon == stockBefore.SoLuongTon && persisted.SoLuongNhap == stockBefore.SoLuongNhap,
                "repricing preserves inventory");
            Check(JsonSerializer.SerializeToElement(price, json).TryGetProperty("giaBan", out _), "price response is flat LotPrice DTO");
        }
        Check(await db.CanhBaoHanSuDung.CountAsync() == alertsBefore, "repricing preserves expiry history");
        db.ChangeTracker.Clear();
        await db.LoSanPham.Where(x => x.MaLo == lot.MaLo).ExecuteUpdateAsync(s => s.SetProperty(x => x.HanSuDung, DateTime.UtcNow.AddSeconds(-1)));
        try { await service.SetPrice(lot.MaLo, owner, new PriceRequest(null, null, true), default); throw new Exception("Expired repricing accepted"); }
        catch (ApiException e) when (e.Status == 409) { Console.WriteLine("PASS expired lot cannot be repriced"); }
    }
}
