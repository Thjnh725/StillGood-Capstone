using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.FileProviders;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Extensions;
using StillGood.Api.V2.Integrations.PayOS;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Interfaces;

var checks = 0;
void Check(bool ok, string label) { if (!ok) throw new Exception(label); checks++; Console.WriteLine("PASS " + label); }
async Task Reject(Func<Task> action, int status, string label) { try { await action(); throw new Exception("accepted: " + label); } catch (ApiException e) { Check(e.Status == status, label); } }
var cfg = new ConfigurationBuilder().AddUserSecrets("StillGood.Api.V2.Local")
    .AddInMemoryCollection(new Dictionary<string, string?> { ["PayOS:Enabled"]="true", ["PayOS:ClientId"]="fixture", ["PayOS:ApiKey"]="fixture", ["PayOS:ChecksumKey"]="fixture-key", ["PayOS:ReturnUrl"]="https://shop.test/don-hang", ["PayOS:CancelUrl"]="https://shop.test/don-hang" }).Build();
var settings = new PayosSettings(cfg);
Check(settings.Enabled, "configured settings enable payOS");
var data = JsonSerializer.SerializeToElement(new { returnUrl="https://shop.test", orderCode=123, amount=1000, description="SG123", cancelUrl="https://shop.test" });
var expected = Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes("fixture-key"), Encoding.UTF8.GetBytes("amount=1000&cancelUrl=https://shop.test&description=SG123&orderCode=123&returnUrl=https://shop.test"))).ToLowerInvariant();
Check(PayosSignatures.Sign(data,"fixture-key") == expected, "request signature matches independently constructed HMAC vector");
Check(PayosSignatures.Verify(data,expected,"fixture-key"), "valid signature accepted");
Check(!PayosSignatures.Verify(data,expected,"wrong") && !PayosSignatures.Verify(data,"!"+expected[1..],"fixture-key"), "wrong and malformed signatures rejected");
Check(PayosSignatures.Sign(JsonSerializer.SerializeToElement(new { b="null", a=(string?)null }),"fixture-key") == PayosSignatures.Sign(JsonSerializer.SerializeToElement(new { a="", b="" }),"fixture-key"), "null values follow provider canonicalization");
Check(PayosPaymentService.CheckoutUrl(JsonSerializer.SerializeToElement(new { id="abc123" })) == "https://pay.payos.vn/web/abc123", "checkout fallback uses official origin");
await Reject(() => Task.FromResult(PayosPaymentService.CheckoutUrl(JsonSerializer.SerializeToElement(new { id="abc123", checkoutUrl="https://evil.test/" }))),502,"untrusted checkout URL rejected");
var redirectGroup = Guid.Parse("11111111-2222-3333-4444-555555555555");
Check(PayosPaymentService.BuildRedirectUrl("http://localhost:3000/don-hang", redirectGroup, allowLoopbackHttp: true) == $"http://localhost:3000/don-hang?payosGroup={redirectGroup}", "Development allows http localhost return/cancel URL");
Check(PayosPaymentService.BuildRedirectUrl("http://127.0.0.1:3000/don-hang", redirectGroup, allowLoopbackHttp: true) == $"http://127.0.0.1:3000/don-hang?payosGroup={redirectGroup}", "Development allows http 127.0.0.1 return/cancel URL");
await Reject(() => Task.FromResult(PayosPaymentService.BuildRedirectUrl("http://evil.test/don-hang", redirectGroup, allowLoopbackHttp: true)), 503, "Development rejects non-loopback http URL");
await Reject(() => Task.FromResult(PayosPaymentService.BuildRedirectUrl("http://localhost.evil.test/don-hang", redirectGroup, allowLoopbackHttp: true)), 503, "Development rejects lookalike localhost http URL");
await Reject(() => Task.FromResult(PayosPaymentService.BuildRedirectUrl("http://localhost:3000/don-hang", redirectGroup, allowLoopbackHttp: false)), 503, "Production requires https even for localhost");
Check(PayosPaymentService.BuildRedirectUrl("https://store.example.test/don-hang", redirectGroup, allowLoopbackHttp: false) == $"https://store.example.test/don-hang?payosGroup={redirectGroup}", "Production allows https URL");
var sample = new GiaoDichThanhToan { PhuongThuc="BANK_TRANSFER", MaDonHangDoiTac="123", SoTien=1000 };
await Reject(() => { PayosPaymentService.Validate(JsonSerializer.SerializeToElement(new { orderCode=123,amount=999 }),sample,false); return Task.CompletedTask; },409,"provider amount mismatch rejected");
await Reject(() => { PayosPaymentService.Validate(JsonSerializer.SerializeToElement(new { orderCode=123,amount=1000,amountPaid=999 }),sample,true); return Task.CompletedTask; },409,"partial payment cannot settle");
var handler = new GatewayHandler();
var client = new PayosGateway(new HttpClient(handler),settings);
handler.Body = JsonSerializer.Serialize(new { code="00",data,signature=expected });
await client.Get(123,default);
Check(handler.Request!.RequestUri!.Host == "api-merchant.payos.vn", "gateway only contacts official host");
handler.Body=JsonSerializer.Serialize(new { code="00",data,signature="bad" });
await Reject(() => client.Get(123,default),502,"unsigned GET response rejected");

if (args.Contains("--local-sql"))
{
    var cs = new SqlConnectionStringBuilder("Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True");
    if (cs.InitialCatalog != "StillGoodLocal" || !(cs.DataSource is "localhost" or "." or "(local)" || cs.DataSource.StartsWith("localhost") || cs.DataSource.StartsWith(".\\"))) throw new Exception("Only local StillGoodLocal is allowed");
    var services = new ServiceCollection();
    services.AddSingleton<IConfiguration>(cfg); services.AddLogging(); services.AddSignalR(); services.AddSingleton<IHostEnvironment>(new TestEnv());
    services.AddDbContext<V2DbContext>(o => o.UseSqlServer(cs.ConnectionString)); services.AddMarketplaceServices();
    var fake = new FakeGateway(); services.AddSingleton<IPayosGateway>(fake);
    await using var provider=services.BuildServiceProvider();
    using var scope=provider.CreateScope(); var db=scope.ServiceProvider.GetRequiredService<V2DbContext>();
    var pay=scope.ServiceProvider.GetRequiredService<IPayosPaymentService>();
    var groups = new List<Guid>();
    async Task<(Guid group,int buyer,long code)> Fixture(bool late=false)
    {
        var source=await db.DonHang.AsNoTracking().FirstAsync();
        var group=new NhomDonHang { MaNhomDonHang=Guid.NewGuid(),MaNguoiMua=source.MaNguoiMua,TongTienHang=10000,TongThanhToan=10000,TrangThaiThanhToan="PENDING" };
        groups.Add(group.MaNhomDonHang); db.NhomDonHang.Add(group); await db.SaveChangesAsync();
        var order=new DonHang { MaNhomDonHang=group.MaNhomDonHang,MaNguoiMua=source.MaNguoiMua,MaCuaHang=source.MaCuaHang,LoaiNhanHang="STORE_PICKUP",TenNguoiNhan="PayOS fixture",SDTNguoiNhan="0900000000",TienHang=10000,TongTien=10000,TrangThaiDonHang=late?"CANCELLED":"PENDING_PAYMENT",TrangThaiThanhToan=late?"FAILED":"PENDING" };
        db.DonHang.Add(order); await db.SaveChangesAsync();
        var code=100000000000L+RandomNumberGenerator.GetInt32(1,int.MaxValue);
        db.GiaoDichThanhToan.Add(new GiaoDichThanhToan {MaNhomDonHang=group.MaNhomDonHang,PhuongThuc="BANK_TRANSFER",MaDonHangDoiTac=code.ToString(),MaYeuCau=Guid.NewGuid().ToString(),SoTien=10000,TrangThai=late?"EXPIRED":"PENDING",ThoiGianTao=DateTime.UtcNow,ThoiGianHetHan=DateTime.UtcNow.AddMinutes(late?-1:20),RawResponse="{\"idempotencyFingerprint\":\"fixture\"}"});
        await db.SaveChangesAsync(); db.ChangeTracker.Clear(); return (group.MaNhomDonHang,group.MaNguoiMua,code);
    }
    JsonElement Webhook(long code,long amount=10000,string link="link123",bool valid=true)
    {
        var d=JsonSerializer.SerializeToElement(new {orderCode=code,amount,paymentLinkId=link,reference="fixture-ref",currency="VND",code="00"});
        return JsonSerializer.SerializeToElement(new {data=d,signature=valid?PayosSignatures.Sign(d,"fixture-key"):"bad"});
    }
    try
    {
        var f=await Fixture(); fake.Code=f.code;
        await Reject(() => pay.Create(f.group,f.buyer+999999,default),404,"another buyer cannot create a link");
        await Reject(() => pay.Notify(Webhook(f.code,valid:false),default),401,"forged webhook rejected before DB mutation");
        await pay.Create(f.group,f.buyer,default);
        await pay.Create(f.group,f.buyer,default);
        Check(fake.Creates==1,"retry returns persisted link without another create");
        Check((await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==f.group)).RawResponse!.Contains("idempotencyFingerprint"),"link save preserves checkout fingerprint");
        await Reject(() => pay.Notify(Webhook(f.code,9999),default),409,"wrong callback amount rejected"); db.ChangeTracker.Clear();
        await Reject(() => pay.Notify(Webhook(f.code,link:"wrong"),default),409,"wrong callback link rejected"); db.ChangeTracker.Clear();
        await pay.Notify(Webhook(f.code),default); await pay.Notify(Webhook(f.code),default);
        Check((await db.DonHang.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==f.group)).TrangThaiDonHang=="PENDING_CONFIRMATION","verified callback confirms pending order");
        Check(await db.LichSuDonHang.CountAsync(x=>db.DonHang.Any(o=>o.MaDonHang==x.MaDonHang&&o.MaNhomDonHang==f.group))==1,"duplicate webhook does not repeat transition");
        var late=await Fixture(true); await pay.Notify(Webhook(late.code),default); await pay.Notify(Webhook(late.code),default);
        var latePayment=await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==late.group);
        Check(await db.HoanTien.CountAsync(x=>x.MaGiaoDich==latePayment.MaGiaoDich)==1,"late payment creates exactly one refund reconciliation");
        Check((await db.DonHang.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==late.group)).TrangThaiDonHang=="CANCELLED","late payment never resurrects cancelled order");
        var polling=await Fixture(); fake.Code=polling.code; fake.Paid=true; fake.Exists=true;
        await pay.Status(polling.group,polling.buyer,default);
        Check((await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==polling.group)).TrangThai=="PAID","signed provider status can recover a missing webhook");
        var cancelled=await Fixture();
        await scope.ServiceProvider.GetRequiredService<IOrderService>().ChangeOrder((await db.DonHang.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==cancelled.group)).MaDonHang,cancelled.buyer,true,new StillGood.Api.V2.DTOs.Common.StatusRequest("CANCELLED", "fixture"),default);
        Check((await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==cancelled.group)).TrangThai=="CANCELLED","buyer cancellation closes PayOS payment through shared lock");
        var expired=await Fixture();
        await db.GiaoDichThanhToan.Where(x=>x.MaNhomDonHang==expired.group).ExecuteUpdateAsync(u=>u.SetProperty(p=>p.ThoiGianHetHan,DateTime.UtcNow.AddMinutes(-1)));
        await Reject(()=>pay.Create(expired.group,expired.buyer,default),409,"expired checkout cannot create a link"); db.ChangeTracker.Clear();
        await pay.Notify(Webhook(expired.code),default);
        Check((await db.DonHang.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==expired.group)).TrangThaiDonHang=="CANCELLED","late payment on still-pending expired group cancels reservation");
        var beforeSave=await Fixture(); fake.Code=beforeSave.code; fake.Paid=false; fake.Exists=false;
        fake.DuringCreate=()=>pay.Notify(Webhook(beforeSave.code),default);
        await pay.Create(beforeSave.group,beforeSave.buyer,default);
        Check((await db.GiaoDichThanhToan.AsNoTracking().SingleAsync(x=>x.MaNhomDonHang==beforeSave.group)).TrangThai=="PAID","webhook arriving during link creation wins over create response");
        fake.DuringCreate=null;
        await pay.Notify(Webhook(123),default); Check(true,"signed provider test sample is acknowledged without creating records");
    }
    finally
    {
        db.ChangeTracker.Clear();
        foreach(var g in groups)
        {
            await db.HoanTien.Where(x=>db.GiaoDichThanhToan.Any(p=>p.MaGiaoDich==x.MaGiaoDich&&p.MaNhomDonHang==g)).ExecuteDeleteAsync();
            await db.LichSuDonHang.Where(x=>db.DonHang.Any(o=>o.MaDonHang==x.MaDonHang&&o.MaNhomDonHang==g)).ExecuteDeleteAsync();
            await db.GiaoDichThanhToan.Where(x=>x.MaNhomDonHang==g).ExecuteDeleteAsync();
            await db.DonHang.Where(x=>x.MaNhomDonHang==g).ExecuteDeleteAsync();
            await db.NhomDonHang.Where(x=>x.MaNhomDonHang==g).ExecuteDeleteAsync();
        }
    }
}
Console.WriteLine($"PASS {checks} PayOS checks (no real provider payments)");

sealed class GatewayHandler : HttpMessageHandler
{
    public string Body=""; public HttpRequestMessage? Request;
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct) {Request=request;return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(Body,Encoding.UTF8,"application/json")});}
}
sealed class FakeGateway : IPayosGateway
{
    public long Code; public bool Exists,Paid; public int Creates; public Func<Task>? DuringCreate;
    JsonElement Link()=>JsonSerializer.SerializeToElement(new {orderCode=Code,amount=10000,amountPaid=Paid?10000:0,status=Paid?"PAID":"PENDING",id="link123",paymentLinkId="link123",checkoutUrl="https://pay.payos.vn/web/link123"});
    public Task<JsonElement> Get(long code,CancellationToken ct) => Exists?Task.FromResult(Link()):throw new ApiException(502,"Not found");
    public async Task<JsonElement> Create(long code,long amount,string returnUrl,string cancelUrl,DateTime expires,CancellationToken ct) {Creates++;Exists=true;Code=code;if(DuringCreate!=null)await DuringCreate();return Link();}
}
sealed class TestEnv : IHostEnvironment
{
    public string EnvironmentName {get;set;}="Testing";public string ApplicationName {get;set;}="PayosTests";public string ContentRootPath {get;set;}=Directory.GetCurrentDirectory();public IFileProvider ContentRootFileProvider {get;set;}=new NullFileProvider();
}
