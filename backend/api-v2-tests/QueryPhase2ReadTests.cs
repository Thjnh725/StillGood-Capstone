using System.Text.Json;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Integrations.Shipping;
using StillGood.Api.V2.DTOs.Shipping;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Notifications;
using Microsoft.EntityFrameworkCore.Diagnostics;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class QueryPhase2ReadTests
{
    public static async Task Run()
    {
        var counter=new CountReads();
        await using var db=new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(Environment.GetEnvironmentVariable("QUERY_AUDIT_CONNECTION")
            ?? "Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True").AddInterceptors(counter).Options);
        static void Check(bool ok,string label) { if(!ok) throw new Exception(label); Console.WriteLine("PASS "+label); }
        // Original correlated query is kept here as an independent reference, evaluated before aggregation.
        var original=await (from o in db.DonHang.AsNoTracking()
            where o.TrangThaiDonHang=="COMPLETED" && o.TrangThaiThanhToan=="PAID"
            let completedAt=db.LichSuDonHang.Where(h => h.MaDonHang==o.MaDonHang && h.TrangThaiMoi=="COMPLETED").Max(h => (DateTime?)h.ThoiGian)
            where completedAt!=null
            select new { o.MaDonHang,o.MaCuaHang,At=completedAt.Value,Product=o.TienHang-o.GiamGiaNguoiBan,
                Refund=(from l in db.SoCaiVi join r in db.HoanTien on l.MaHoanTien equals r.MaHoanTien join c in db.ChiTietDonHang on r.MaChiTietDonHang equals c.MaChiTietDonHang
                    where l.LoaiBut=="TRU_HOAN_TIEN" && c.MaDonHang==o.MaDonHang select (decimal?)(-l.SoTien)).Sum()??0m }).ToListAsync();
        var actual=await SellerRevenue.Lines(db).ToListAsync();
        var baseline=original.ToDictionary(x => x.MaDonHang);
        Check(actual.Count==original.Count && actual.All(x => baseline.TryGetValue(x.MaDonHang,out var old) && x.CompletedAt==old.At && x.ProductRevenue==old.Product && x.Refunded==old.Refund),"pre-aggregated revenue matches original per order/history/refund");
        var days=await SellerRevenue.Lines(db).GroupBy(x => x.CompletedAt.Date).Select(g => new { Day=g.Key,Count=g.Count(),Amount=g.Sum(x => x.ProductRevenue-x.Refunded) }).ToListAsync();
        var expected=original.GroupBy(x => x.At.Date).ToDictionary(g => g.Key,g => (Count:g.Count(),Amount:g.Sum(x => x.Product-x.Refund)));
        Check(days.Count==expected.Count && days.All(x => expected[x.Day]==(x.Count,x.Amount)),"SQL daily revenue matches original in-memory aggregation");
        var buyerId=await db.NguoiMua.OrderByDescending(b => db.SoCaiViNguoiMua.Count(x => x.MaNguoiMua==b.MaNguoiMua)).Select(b => b.MaNguoiMua).FirstAsync();
        counter.Count=0;
        var wallet=JsonSerializer.SerializeToElement(await new BuyerWalletService(db).Get(new RequestActor(buyerId,"Buyer"),1,default));
        Check(counter.Count==3,"buyer wallet uses three SQL commands instead of five");
        var ledger=db.SoCaiViNguoiMua.Where(x => x.MaNguoiMua==buyerId);
        Check(wallet.GetProperty("tongNhan").GetDecimal()==(await ledger.Where(x => x.SoTien>0).SumAsync(x => (decimal?)x.SoTien)??0),"wallet received amount matches baseline");
        Check(wallet.GetProperty("tongDaDung").GetDecimal()==-(await ledger.Where(x => x.SoTien<0).SumAsync(x => (decimal?)x.SoTien)??0),"wallet spent amount matches baseline");
        var empty=JsonSerializer.SerializeToElement(await new BuyerWalletService(db).Get(new RequestActor(-1,"Buyer"),1,default));
        Check(empty.GetProperty("tongNhan").GetDecimal()==0 && !empty.GetProperty("coTrangSau").GetBoolean(),"empty wallet returns zeros and no next page");
        var files=new FilesController(null!,db);
        var method=typeof(FilesController).GetMethod("IsPrivateDocument",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic)!;
        var keys=new List<string>{"nonexistent-query-audit-key-"+Guid.NewGuid().ToString("N")};
        keys.AddRange(await db.CuaHang.Where(s => s.HinhAnhGiayPhep!=null).Select(s => s.HinhAnhGiayPhep!).Take(2).ToListAsync());
        keys.AddRange(await db.HinhAnhKhieuNai.Select(x => x.Url).Take(2).ToListAsync());
        foreach(var key in keys)
        {
            var wasPrivate=await db.HoanTien.AnyAsync(r => r.ChungTuUrl!=null && r.ChungTuUrl.Contains(key))
                || await db.CuaHang.AnyAsync(s => s.HinhAnhGiayPhep!=null && s.HinhAnhGiayPhep.Contains(key))
                || await db.NguoiBan.AnyAsync(b => b.AnhCCCDMatTruoc!=null && b.AnhCCCDMatTruoc.Contains(key) || b.AnhCCCDMatSau!=null && b.AnhCCCDMatSau.Contains(key))
                || await db.HinhAnhKhieuNai.AnyAsync(h => h.Url.Contains(key))
                || await db.KhieuNai.AnyAsync(k => k.DoiHangXacMinhUrl!=null && k.DoiHangXacMinhUrl.Contains(key));
            counter.Count=0;
            var isPrivate=await (Task<bool>)method.Invoke(files,new object[]{key,CancellationToken.None})!;
            Check(isPrivate==wasPrivate && counter.Count==1,"file privacy union matches original and executes one query");
        }
        var candidates=await db.DonGiaoTanNoi.AsNoTracking().Where(d => d.MaDVVC!=null && d.MaVanDon!=null).OrderByDescending(d => d.MaDonHang).Take(100).ToListAsync();
        var shipment=candidates.FirstOrDefault(d => !StillGood.Api.V2.Domain.Shipping.ShipmentStatus.IsTerminal(d.TrangThaiVanChuyen));
        if(shipment!=null)
        {
            var deliver=typeof(ShippingOutboxWorker).GetMethod("Deliver",System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.NonPublic)!;
            var fake=new CarrierRecorder(); var config=new ConfigurationBuilder().Build();
            counter.Count=0;
            var outcome=await (Task<CarrierCallResult>)deliver.Invoke(null,new object[]{db,fake,config,new HopThuDiVanChuyen { MaDonHang=shipment.MaDonHang,Loai="CARRIER_REGISTER" },CancellationToken.None})!;
            Check(outcome.Success && counter.Count==2 && fake.Registration?.MaVanDon==shipment.MaVanDon,"carrier registration payload uses two SELECTs instead of five");
            var order=await db.DonHang.AsNoTracking().SingleAsync(x => x.MaDonHang==shipment.MaDonHang);
            var store=await db.CuaHang.AsNoTracking().SingleAsync(x => x.MaCuaHang==order.MaCuaHang);
            Check(fake.Registration!.TenCuaHang==store.TenCuaHang && fake.Registration.DiaChiGiao==order.DiaChiNhan && fake.Registration.SoTienCOD==shipment.SoTienCOD,"carrier payload retains sender/recipient/COD snapshots");
            counter.Count=0;
            await (Task<CarrierCallResult>)deliver.Invoke(null,new object[]{db,fake,config,new HopThuDiVanChuyen { MaDonHang=shipment.MaDonHang,Loai="CARRIER_CANCEL" },CancellationToken.None})!;
            Check(counter.Count==1 && fake.Cancelled==shipment.MaVanDon,"carrier cancellation uses one SELECT and same waybill");
        }
        Console.WriteLine("Phase 2 read-only comparisons passed.");
    }
    private sealed class CarrierRecorder:IShippingCarrierClient
    {
        public CarrierRegistration? Registration; public string? Cancelled;
        public Task Register(CarrierShipmentRequest request,CancellationToken ct)=>throw new Exception("Legacy registration not expected.");
        public Task<CarrierCallResult> RegisterSigned(string code,CarrierRegistration registration,CancellationToken ct) { Registration=registration; return Task.FromResult(new CarrierCallResult(true)); }
        public Task<CarrierCallResult> CancelSigned(string code,string waybill,CancellationToken ct) { Cancelled=waybill; return Task.FromResult(new CarrierCallResult(true)); }
    }
    private sealed class CountReads:DbCommandInterceptor
    {
        public int Count;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,CommandEventData data,InterceptionResult<DbDataReader> result,CancellationToken ct=default)
        { Count++; return ValueTask.FromResult(result); }
    }
}
