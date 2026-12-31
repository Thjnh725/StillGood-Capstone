using System.Data.Common;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Cart;
using StillGood.Api.V2.DTOs.Payments;
using StillGood.Api.V2.DTOs.Shipping;
using StillGood.Api.V2.DTOs.Common;
using StillGood.Api.V2.DTOs.Orders;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Extensions;
using StillGood.Api.V2.Integrations.MoMo;
using StillGood.Api.V2.Integrations.Shipping;
using StillGood.Api.V2.Services.Interfaces;
using StillGood.Api.V2.Models;

// Destructive fixtures are restricted to a separately restored copy, never the app's database.
internal static class QueryTransactionTests
{
    public static async Task Run()
    {
        var connection = Environment.GetEnvironmentVariable("QUERY_TRANSACTION_CONNECTION")
            ?? "Server=localhost;Database=StillGoodQueryAudit_20261107;Integrated Security=True;TrustServerCertificate=True";
        var parsed = new SqlConnectionStringBuilder(connection);
        if (parsed.DataSource != "localhost" || parsed.InitialCatalog != "StillGoodQueryAudit_20261107")
            throw new InvalidOperationException("Transaction tests require localhost/StillGoodQueryAudit_20261107, restored separately.");
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["Shipping:Standard:Enabled"]="true", ["Shipping:Express:Enabled"]="true",
            ["MoMoV2:Enabled"]="true", ["MoMoV2:PartnerCode"]="QUERYTEST", ["MoMoV2:AccessKey"]="audit-access",
            ["MoMoV2:SecretKey"]="audit-secret", ["MoMoV2:Endpoint"]="https://test-payment.momo.vn/v2/gateway/api/create",
            ["MoMoV2:RedirectUrl"]="https://invalid.local/return", ["MoMoV2:IpnUrl"]="https://invalid.local/ipn"
        }).Build();
        var counter = new InventoryReads();
        var commitFailure = new FailCommit();
        var services = new ServiceCollection();
        services.AddSingleton<IConfiguration>(config); services.AddLogging(); services.AddSignalR();
        services.AddDbContext<V2DbContext>(o => o.UseSqlServer(connection).AddInterceptors(counter, commitFailure));
        services.AddMarketplaceServices();
        services.AddSingleton<IMomoGatewayClient, NoGateway>();
        services.AddSingleton<IShippingCarrierClient, NoCarrier>();
        await using var provider = services.BuildServiceProvider();
        using var setup = provider.CreateScope(); var db = setup.ServiceProvider.GetRequiredService<V2DbContext>();
        var store = await db.CuaHang.FirstAsync(s => s.TrangThaiXetDuyet == "APPROVED" && s.TrangThaiHoatDong == "ACTIVE"
            && db.NguoiBan.Any(b => b.MaNguoiBan == s.MaNguoiBan && b.TrangThaiTaiKhoan == "ACTIVE" && b.TrangThaiXetDuyet == "APPROVED")
            && db.SanPham.Count(p => p.MaCuaHang == s.MaCuaHang && p.TrangThai == "ACTIVE" && db.LoSanPham.Any(l => l.MaSanPham == p.MaSanPham)) >= 2);
        var lots = await db.LoSanPham.Where(l => db.SanPham.Any(p => p.MaSanPham == l.MaSanPham && p.MaCuaHang == store.MaCuaHang && p.TrangThai == "ACTIVE"))
            .OrderBy(l => l.MaLo).Take(2).ToArrayAsync();
        var ids = lots.Select(l => l.MaLo).ToArray();
        var now = DateTime.UtcNow;
        foreach (var lot in lots) { lot.TrangThai="ACTIVE"; lot.NgayNhap=now.AddDays(-10); lot.HanSuDung=now.AddDays(60); lot.LaGiaiCuuTrongNgay=false; lot.SoLuongTon=10; lot.SoLuongDaGiu=0; }
        store.ViDo=10.77m; store.KinhDo=106.70m;
        var buyers = await db.NguoiMua.Where(b => b.TrangThai == "ACTIVE").OrderBy(b => b.MaNguoiMua).Take(2).ToListAsync();
        var addresses = new List<DiaChiNguoiMua>();
        foreach (var buyer in buyers)
        {

            var address = new DiaChiNguoiMua { MaNguoiMua=buyer.MaNguoiMua, DiaChi="Query audit test", TenNguoiNhan="Audit", SDT="0912345678", TrangThai="ACTIVE", ViDo=10.77m, KinhDo=106.70m };
            db.DiaChiNguoiMua.Add(address); addresses.Add(address);
            var cartIds = db.GioHang.Where(c => c.MaNguoiMua == buyer.MaNguoiMua).Select(c => c.MaGioHang);
            await db.ChiTietGioHang.Where(i => cartIds.Contains(i.MaGioHang)).ExecuteDeleteAsync();
        }
        await db.SaveChangesAsync(); db.ChangeTracker.Clear();
        async Task AddCart(int ix)
        {
            using var scope = provider.CreateScope(); var cart = scope.ServiceProvider.GetRequiredService<ICartService>();
            foreach (var id in ids) await cart.SetCart(buyers[ix].MaNguoiMua, new CartRequest(id, 1), default);
        }
        CheckoutRequest Request(int ix, string method, string key) => new(null, null, PhuongThucThanhToan: method,
            MaLoList: ids.ToList(), Stores: [new(store.MaCuaHang, "DELIVERY", addresses[ix].MaDiaChi, "STANDARD")],
            MaYeuCauThanhToan: key, Items: ids.Select(id => new CheckoutItemChoice(id,1)).ToList());
        async Task<JsonElement> Checkout(int ix, CheckoutRequest request)
        {
            using var scope = provider.CreateScope();
            return JsonSerializer.SerializeToElement(await scope.ServiceProvider.GetRequiredService<IOrderService>().Checkout(buyers[ix].MaNguoiMua,request,default));
        }
        async Task AssertStock(int available, int held, string label)
        {
            var rows = await db.LoSanPham.AsNoTracking().Where(l => ids.Contains(l.MaLo)).ToListAsync();
            Check(rows.All(l => l.SoLuongTon==available && l.SoLuongDaGiu==held),label);
        }
        var key = "audit_"+Guid.NewGuid().ToString("N");
        await AddCart(0); counter.Count=0;
        var request = Request(0,"CASH",key);
        var cash = await Checkout(0,request);
        Check(counter.Count==1,"multi-item checkout reads tracked lots in one batch");
        await AssertStock(9,1,"checkout reserves each selected lot once");
        var again = await Checkout(0,request);
        Check(again.GetProperty("MaNhomDonHang").GetGuid()==cash.GetProperty("MaNhomDonHang").GetGuid(),"checkout idempotency returns original group");
        await AssertStock(9,1,"checkout retry does not reserve again");
        using (var scope=provider.CreateScope())
        {
            counter.Count=0;
            await scope.ServiceProvider.GetRequiredService<IOrderService>().ChangeOrder(cash.GetProperty("orders")[0].GetProperty("MaDonHang").GetInt32(),buyers[0].MaNguoiMua,true,new StatusRequest("CANCELLED"),default);
            Check(counter.Count==1,"cash cancellation restores lots with one batch read");
        }
        await AssertStock(10,0,"cash cancellation restores exact stock");
        await AddCart(0);
        var momo = await Checkout(0,Request(0,"MOMO","audit_"+Guid.NewGuid().ToString("N")));
        var groupId=momo.GetProperty("MaNhomDonHang").GetGuid();
        await db.LoSanPham.Where(l => ids.Contains(l.MaLo)).ExecuteUpdateAsync(s => s.SetProperty(l => l.HanSuDung,now.AddDays(-1)));
        var payment=await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(p => p.MaNhomDonHang==groupId);
        var callback=new MomoIpn("QUERYTEST",payment.MaDonHangDoiTac,payment.MaYeuCau,(long)payment.SoTien,"Audit","momo_wallet",987654321,0,"Successful","qr",DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),"","");
        callback=callback with { Signature=MomoSignatures.Hash("audit-secret",MomoSignatures.NotificationRaw("audit-access",callback)) };
        async Task Notify() { using var scope=provider.CreateScope(); await scope.ServiceProvider.GetRequiredService<IMoMoPaymentService>().Notify(callback,default); }
        counter.Count=0; await Notify();
        Check(counter.Count==1,"late MoMo success restores inventory with one batch read");
        await AssertStock(10,0,"late payment releases exact reservations");
        await Notify();
        await AssertStock(10,0,"duplicate MoMo callback does not restore stock twice");
        Check(await db.HoanTien.CountAsync(r => r.MaGiaoDich==payment.MaGiaoDich)==1,"late payment queues one refund");
        await db.LoSanPham.Where(l => ids.Contains(l.MaLo)).ExecuteUpdateAsync(s => s.SetProperty(l => l.HanSuDung,now.AddDays(60)).SetProperty(l => l.TrangThai,"ACTIVE"));
        await AddCart(0);
        var rollbackKey="audit_"+Guid.NewGuid().ToString("N");
        commitFailure.Armed=true;
        try { await Checkout(0,Request(0,"CASH",rollbackKey)); throw new Exception("Expected injected commit failure."); }
        catch(InvalidOperationException e) when(e.Message=="Audit injected commit failure") { }
        await AssertStock(10,0,"commit failure rolls back every inventory update");
        Check(!await db.GiaoDichThanhToan.AnyAsync(p => p.MaYeuCau==rollbackKey),"commit failure leaves no payment row");
        await AddCart(0);
        var success=await Checkout(0,Request(0,"MOMO","audit_"+Guid.NewGuid().ToString("N")));
        var successGroup=success.GetProperty("MaNhomDonHang").GetGuid();
        var successPayment=await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(p => p.MaNhomDonHang==successGroup);
        var successIpn=callback with { OrderId=successPayment.MaDonHangDoiTac, RequestId=successPayment.MaYeuCau, Amount=(long)successPayment.SoTien, TransId=987654322 };
        successIpn=successIpn with { Signature=MomoSignatures.Hash("audit-secret",MomoSignatures.NotificationRaw("audit-access",successIpn)) };
        using(var scope=provider.CreateScope()) await scope.ServiceProvider.GetRequiredService<IMoMoPaymentService>().Notify(successIpn,default);
        Check(await db.DonHang.CountAsync(o => o.MaNhomDonHang==successGroup && o.TrangThaiDonHang=="PENDING_CONFIRMATION" && o.TrangThaiThanhToan=="PAID")==1,"successful MoMo callback confirms order and batched notification data");
        await AssertStock(9,1,"successful MoMo callback retains reservation for fulfilment");
        await AddCart(0);
        var rejected=await Checkout(0,Request(0,"MOMO","audit_"+Guid.NewGuid().ToString("N")));
        var rejectedGroup=rejected.GetProperty("MaNhomDonHang").GetGuid();
        var rejectedPayment=await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(p => p.MaNhomDonHang==rejectedGroup);
        var rejectedIpn=callback with { OrderId=rejectedPayment.MaDonHangDoiTac, RequestId=rejectedPayment.MaYeuCau, Amount=(long)rejectedPayment.SoTien, ResultCode=1006, TransId=987654323 };
        rejectedIpn=rejectedIpn with { Signature=MomoSignatures.Hash("audit-secret",MomoSignatures.NotificationRaw("audit-access",rejectedIpn)) };
        counter.Count=0;
        using(var scope=provider.CreateScope()) await scope.ServiceProvider.GetRequiredService<IMoMoPaymentService>().Notify(rejectedIpn,default);
        Check(counter.Count==1,"failed MoMo callback batch-loads unpaid group inventory");
        await AssertStock(9,1,"failed MoMo callback restores only its own reservation");
        // Two buyers competing for the final unit of both lots. The real checkout retries deadlock victims.
        await db.LoSanPham.Where(l => ids.Contains(l.MaLo)).ExecuteUpdateAsync(s => s.SetProperty(l => l.HanSuDung,now.AddDays(60)).SetProperty(l => l.TrangThai,"ACTIVE").SetProperty(l => l.SoLuongTon,1).SetProperty(l => l.SoLuongDaGiu,0));
        await AddCart(0); await AddCart(1);
        async Task<bool> Compete(int ix)
        {
            try { await Checkout(ix,Request(ix,"CASH","audit_"+Guid.NewGuid().ToString("N"))); return true; }
            catch(ApiException e) when(e.Status==409) { return false; }
        }
        var results=await Task.WhenAll(Compete(0),Compete(1));
        Check(results.Count(x => x)==1,"concurrent checkout admits exactly one buyer for final stock");
        await AssertStock(0,1,"concurrent checkout cannot oversell");
        var losingIx=results[0]?1:0;
        Check(!await db.GiaoDichThanhToan.AnyAsync(p => p.MaNhomDonHang!=groupId && p.MaYeuCau.StartsWith("audit_") && db.NhomDonHang.Any(g => g.MaNhomDonHang==p.MaNhomDonHang && g.MaNguoiMua==buyers[losingIx].MaNguoiMua && g.CreatedAt>=now) && p.TrangThai=="PENDING"),"losing transaction leaves no pending payment");
        Console.WriteLine("Transaction audit completed on isolated database only; gateways never called.");
    }
    private static void Check(bool ok,string label) { if(!ok) throw new Exception(label); Console.WriteLine("PASS "+label); }
    private sealed class InventoryReads:DbCommandInterceptor
    {
        public int Count;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,CommandEventData eventData,InterceptionResult<DbDataReader> result,CancellationToken ct=default)
        { if(command.CommandText.Contains("InventoryBatch.LoadTrackedLots")) Interlocked.Increment(ref Count); return ValueTask.FromResult(result); }
    }
    private sealed class FailCommit:DbTransactionInterceptor
    {
        public bool Armed;
        public override ValueTask<InterceptionResult> TransactionCommittingAsync(DbTransaction transaction,TransactionEventData eventData,InterceptionResult result,CancellationToken ct=default)
        {
            if(Armed) { Armed=false; throw new InvalidOperationException("Audit injected commit failure"); }
            return ValueTask.FromResult(result);
        }
    }
    private sealed class NoGateway:IMomoGatewayClient
    {
        public Task<MomoGatewayResult> CreatePayment(string endpoint,object payload,CancellationToken ct)=>throw new Exception("External gateway forbidden in audit.");
        public Task<MomoGatewayResult> QueryPayment(string endpoint,object payload,CancellationToken ct)=>throw new Exception("External gateway forbidden in audit.");
    }
    private sealed class NoCarrier:IShippingCarrierClient
    {
        public Task Register(CarrierShipmentRequest request,CancellationToken ct)=>throw new Exception("Carrier call forbidden in audit.");
        public Task<CarrierCallResult> RegisterSigned(string code,CarrierRegistration registration,CancellationToken ct)=>throw new Exception("Carrier call forbidden in audit.");
        public Task<CarrierCallResult> CancelSigned(string code,string waybill,CancellationToken ct)=>throw new Exception("Carrier call forbidden in audit.");
    }
}



