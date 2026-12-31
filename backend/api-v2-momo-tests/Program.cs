// MoMo payment-initiation tests (Option C: claim -> HTTP with no transaction -> save).
// Runs the REAL MoMoPaymentService / OrderService / MomoPaymentRecoveryWorker in-process against the LOCAL database, with a FAKE MoMo
// gateway. MoMo itself (sandbox or production) is NEVER called: the real IMomoGatewayClient is replaced, the MoMoV2 credentials are
// overridden with dummy values, and the program refuses to start unless it is connected to StillGoodLocal.
// Checkout and buyer cancellation go through the running API (http://localhost:5099), which must be started with a MoMoV2:Endpoint
// that is not a real MoMo host (see the usage line below), so that its own recovery worker can never reach MoMo.
//
//   Usage:  ASPNETCORE_ENVIRONMENT=Development MoMoV2__Endpoint=https://invalid.local/create <start the API on 5099>
//           dotnet run --project api-v2-momo-tests [section ...]      (sections: basic, fencing, failures, ipn, cancel, race, recovery, perf)
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Payments;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Extensions;
using StillGood.Api.V2.Integrations.MoMo;
using StillGood.Api.V2.Services.Interfaces;
using StillGood.Api.V2.Services.Notifications;

const string Api = "http://localhost:5099";
var cfg = new ConfigurationBuilder()
    .SetBasePath(Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../api-v2")))
    .AddJsonFile("appsettings.json", optional: true)
    .AddJsonFile("appsettings.example.json", optional: true)
    .AddJsonFile("appsettings.Development.json", optional: true)
    .AddUserSecrets("StillGood.Api.V2.Local")
    .AddInMemoryCollection(new Dictionary<string, string?>
    {
        // Dummy credentials: nothing here can sign a request MoMo would accept, and the fake gateway never sends anything.
        ["MoMoV2:Enabled"] = "true", ["MoMoV2:PartnerCode"] = "TESTPARTNER", ["MoMoV2:AccessKey"] = "test-access-key", ["MoMoV2:SecretKey"] = "test-secret-key",
        ["MoMoV2:Endpoint"] = "https://test-payment.momo.vn/v2/gateway/api/create",
        ["Payments:MomoInitiationLeaseSeconds"] = "20", ["Payments:MomoInitiationWaitSeconds"] = "8", ["Payments:MomoReconcileIntervalSeconds"] = "120",
    }).Build();
var connection = new SqlConnectionStringBuilder(cfg.GetConnectionString("DefaultConnection")) { ApplicationName = "momotest" };
if (!string.Equals(connection.InitialCatalog, "StillGoodLocal", StringComparison.OrdinalIgnoreCase) || !(connection.DataSource is "localhost" or "." or "(local)" || connection.DataSource.StartsWith("localhost", StringComparison.OrdinalIgnoreCase) || connection.DataSource.StartsWith(".\\")))
{
    Console.WriteLine($"REFUSING TO RUN: connected to '{connection.DataSource}/{connection.InitialCatalog}', not the local StillGoodLocal database.");
    return 2;
}
var connectionString = connection.ConnectionString;
var services = new ServiceCollection();
services.AddSingleton<IConfiguration>(cfg);
services.AddLogging();
services.AddSignalR();
services.AddSingleton<IHostEnvironment>(new Env());
services.AddDbContext<V2DbContext>(o => o.UseSqlServer(connectionString));
services.AddMarketplaceServices();
var gateway = new FakeGateway();
services.Replace(ServiceDescriptor.Singleton<IMomoGatewayClient>(gateway));
var sp = services.BuildServiceProvider();
if (sp.GetRequiredService<IMomoGatewayClient>() is not FakeGateway) { Console.WriteLine("REFUSING TO RUN: the real MoMo gateway is registered."); return 2; }

var http = new HttpClient { BaseAddress = new Uri(Api), Timeout = TimeSpan.FromSeconds(120) };
string Sql1(string q) { using var c = new SqlConnection(connectionString); c.Open(); using var cmd = new SqlCommand(q, c) { CommandTimeout = 30 }; return Convert.ToString(cmd.ExecuteScalar()) ?? ""; }
void SqlX(string q) { using var c = new SqlConnection(connectionString); c.Open(); using var cmd = new SqlCommand(q, c) { CommandTimeout = 30 }; cmd.ExecuteNonQuery(); }
async Task<(int status, string body)> Call(HttpMethod method, string path, string? token, object? body = null) { var m = new HttpRequestMessage(method, path); if (body != null) m.Content = JsonContent.Create(body); if (token != null) m.Headers.Add("Authorization", "Bearer " + token); var r = await http.SendAsync(m); return ((int)r.StatusCode, await r.Content.ReadAsStringAsync()); }
async Task<string> Login(string role, string user, string pass = "StillGood@123") { var (_, b) = await Call(HttpMethod.Post, $"/api/auth/login?role={role}", null, new { username = user, password = pass }); return JsonDocument.Parse(b).RootElement.GetProperty("accessToken").GetString()!; }

int passed = 0, failed = 0;
void Check(bool ok, string name, string detail = "") { if (ok) passed++; else failed++; Console.WriteLine($"  {(ok ? "ok  " : "FAIL")} {name}{(ok || detail == "" ? "" : "  -> " + detail)}"); }
void Section(string t) => Console.WriteLine($"\n===== {t}");
void Cfg(string key, int value) => cfg[key] = value.ToString();
void Defaults() { Cfg("Payments:MomoInitiationLeaseSeconds", 20); Cfg("Payments:MomoInitiationWaitSeconds", 8); Cfg("Payments:MomoReconcileIntervalSeconds", 120); gateway.Reset(); }

if (Sql1("SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.GiaoDichThanhToan') AND name IN ('KhoiTaoDen','KhoiTaoToken','SoLanKhoiTao','LanDoiSoatCuoi')") != "4") { Console.WriteLine("REFUSING TO RUN: migration 20261021_momo_initiation_lease.sql has not been applied to StillGoodLocal."); return 2; }
try { var (st, _) = await Call(HttpMethod.Get, "/api/health", null); } catch { Console.WriteLine("REFUSING TO RUN: the API is not listening on :5099."); return 2; }

var tag = DateTime.UtcNow.Ticks.ToString("x");
int NewLot(int store)
{
    return int.Parse(Sql1("INSERT INTO LoSanPham (MaSanPham, MaLoCuaNguoiBan, DonViTinh, NgayNhap, HanSuDung, SoLuongNhap, SoLuongTon, SoLuongDaGiu, PhanTramGiamToiThieu, PhanTramGiamToiDa, GiaBanThuCong, TuDongDieuChinhGia, LaGiaiCuuTrongNgay, MucDoCanHan, TrangThai) OUTPUT inserted.MaLo SELECT TOP 1 p.MaSanPham, 'E2E-MOMO-" + tag + "-" + store + "', 'cai', DATEADD(day,-1,SYSUTCDATETIME()), DATEADD(day,40,SYSUTCDATETIME()), 2000, 2000, 0, 10, 50, 100000, 0, 0, 'NORMAL', 'ACTIVE' FROM SanPham p WHERE p.MaCuaHang=" + store + " AND p.GiaGoc>=150000 ORDER BY p.MaSanPham"));
}
var lot = NewLot(1);
int seq = 0;
var groupsMade = new List<Guid>();
async Task<Buyer> NewBuyer()
{
    var u = $"e2emomo{DateTime.UtcNow.Ticks % 100000000:x}{++seq}";
    await Call(HttpMethod.Post, "/api/auth/register/buyer", null, new { username = u, password = "StillGood@123", fullName = "Momo Test", email = u + "@test.com", phoneNumber = "09" + Random.Shared.Next(10000000, 99999999) });
    var token = await Login("buyer", u);
    var (_, a) = await Call(HttpMethod.Post, "/api/addresses", token, new { diaChi = "12 Nguyễn Huệ, Quận 1, TP.HCM", tenNguoiNhan = "Momo", sdt = "0912345678", macDinh = true });
    return new Buyer(token, JsonDocument.Parse(a).RootElement.GetProperty("maDiaChi").GetInt32(), int.Parse(Sql1($"SELECT MaNguoiMua FROM NguoiMua WHERE TaiKhoan='{u}'")));
}
// A real checkout through the API: orders PENDING_PAYMENT, the payment row PENDING, stock reserved. No gateway call.
async Task<(Guid group, int order, Buyer buyer)> Checkout(int qty = 1, Buyer? who = null, string method = "MOMO")
{
    var b = who ?? await NewBuyer();
    await Call(HttpMethod.Put, "/api/cart/items", b.Token, new { maLo = lot, soLuong = qty });
    var (s, body) = await Call(HttpMethod.Post, "/api/orders/checkout", b.Token, new { phuongThucThanhToan = method, maLoList = new[] { lot }, stores = new object[] { new { maCuaHang = 1, loaiNhanHang = "DELIVERY", maDiaChi = b.AddressId, loaiDichVu = "STANDARD" } } });
    if (s >= 300) throw new Exception($"checkout failed {s} {body}");
    var j = JsonDocument.Parse(body).RootElement;
    var g = j.GetProperty("maNhomDonHang").GetGuid(); groupsMade.Add(g);
    return (g, j.GetProperty("orders")[0].GetProperty("maDonHang").GetInt32(), b);
}
int LotHeld(int l = 0) => int.Parse(Sql1($"SELECT SoLuongDaGiu FROM LoSanPham WHERE MaLo={(l == 0 ? lot : l)}"));
Pay P(Guid g)
{
    using var c = new SqlConnection(connectionString); c.Open();
    using var cmd = new SqlCommand($"SELECT TrangThai, PayUrl, KhoiTaoDen, KhoiTaoToken, SoLanKhoiTao, LanDoiSoatCuoi, SoTien, MaDonHangDoiTac, MaYeuCau, RawResponse, MaKetQua, MaGiaoDichDoiTac FROM GiaoDichThanhToan WHERE MaNhomDonHang='{g}'", c);
    using var r = cmd.ExecuteReader(); r.Read();
    return new Pay(r.GetString(0), r.IsDBNull(1) ? null : r.GetString(1), r.IsDBNull(2) ? null : r.GetDateTime(2), r.IsDBNull(3) ? null : r.GetGuid(3), r.GetInt32(4), r.IsDBNull(5) ? null : r.GetDateTime(5), r.GetDecimal(6), r.GetString(7), r.GetString(8), r.IsDBNull(9) ? null : r.GetString(9), r.IsDBNull(10) ? null : r.GetInt32(10), r.IsDBNull(11) ? null : r.GetString(11));
}
string Orders(Guid g) => Sql1($"SELECT STRING_AGG(TrangThaiDonHang + '/' + TrangThaiThanhToan, ',') FROM DonHang WHERE MaNhomDonHang='{g}'");
string GroupPay(Guid g) => Sql1($"SELECT TrangThaiThanhToan FROM NhomDonHang WHERE MaNhomDonHang='{g}'");
int Refunds(Guid g) => int.Parse(Sql1($"SELECT COUNT(*) FROM HoanTien h JOIN GiaoDichThanhToan p ON p.MaGiaoDich=h.MaGiaoDich WHERE p.MaNhomDonHang='{g}'"));
decimal RefundSum(Guid g) => decimal.Parse(Sql1($"SELECT ISNULL(SUM(h.SoTienHoan),0) FROM HoanTien h JOIN GiaoDichThanhToan p ON p.MaGiaoDich=h.MaGiaoDich WHERE p.MaNhomDonHang='{g}'"));
int Hist(int order, string note) => int.Parse(Sql1($"SELECT COUNT(*) FROM LichSuDonHang WHERE MaDonHang={order} AND GhiChu LIKE '%{note}%'"));
string Snapshot(Guid g) => Sql1($"SELECT CONCAT(g.TongThanhToan,'|',p.SoTien,'|',p.MaDonHangDoiTac,'|',p.MaYeuCau,'|',(SELECT STRING_AGG(CONCAT(d.TongTien,'/',d.PhiVanChuyen,'/',d.GiamGiaNguoiBan,'/',d.GiamGiaSan), ',') FROM DonHang d WHERE d.MaNhomDonHang=g.MaNhomDonHang)) FROM NhomDonHang g JOIN GiaoDichThanhToan p ON p.MaNhomDonHang=g.MaNhomDonHang WHERE g.MaNhomDonHang='{g}'");

MomoIpn Ipn(Guid group, int resultCode, long transId = 0, bool badSig = false)
{
    var p = P(group);
    var ipn = new MomoIpn(cfg["MoMoV2:PartnerCode"]!, p.OrderId, p.RequestId, (long)p.Amount, $"StillGood {group}", "momo_wallet", transId == 0 ? Random.Shared.NextInt64(1_000_000_000, 9_000_000_000) : transId, resultCode, resultCode == 0 ? "Successful." : "Declined", "qr", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), "", "");
    var sig = MomoSignatures.Hash(cfg["MoMoV2:SecretKey"]!, MomoSignatures.NotificationRaw(cfg["MoMoV2:AccessKey"]!, ipn));
    return ipn with { Signature = badSig ? new string('0', 64) : sig };
}
async Task<string> Notify(MomoIpn ipn) { try { using var s = sp.CreateScope(); await s.ServiceProvider.GetRequiredService<IMoMoPaymentService>().Notify(ipn, default); return "204"; } catch (ApiException e) { return $"{e.Status}"; } }
async Task<Res> Create(Guid group, Buyer b)
{
    var sw = Stopwatch.StartNew();
    try { using var s = sp.CreateScope(); var o = await s.ServiceProvider.GetRequiredService<IMoMoPaymentService>().Create(group, b.Id, default); return new Res(true, 200, null, o.GetType().GetProperty("PayUrl")?.GetValue(o) as string, null, sw.ElapsedMilliseconds); }
    catch (ApiException e) { return new Res(false, e.Status, e.Code, null, e.RetryAfterSeconds, sw.ElapsedMilliseconds, e.Message); }
}
async Task Sweep() { using var s = sp.CreateScope(); await s.ServiceProvider.GetRequiredService<IOrderService>().HandleStalePayments(DateTime.UtcNow, default); }
async Task<int> Recover() => await new MomoPaymentRecoveryWorker(sp.GetRequiredService<IServiceScopeFactory>(), NullLogger<MomoPaymentRecoveryWorker>.Instance).RunOnce(default);
async Task<(int status, string body)> Cancel(Buyer b, int order, string why = "momo test") => await Call(HttpMethod.Patch, $"/api/orders/{order}/status", b.Token, new { trangThai = "CANCELLED", lyDo = why });
// Stale payments left behind by earlier sections must not use up the recovery worker's batch of 20.
void QuietOthers(Guid keep) => SqlX($"UPDATE GiaoDichThanhToan SET LanDoiSoatCuoi=SYSUTCDATETIME() WHERE KhoiTaoDen IS NOT NULL AND PayUrl IS NULL AND TrangThai='PENDING' AND MaNhomDonHang<>'{keep}'");
async Task WaitPast(DateTime? t, double extraSeconds = 1.3) { var wait = ((t ?? DateTime.UtcNow) - DateTime.UtcNow).TotalSeconds + extraSeconds; if (wait > 0) await Task.Delay(TimeSpan.FromSeconds(wait)); }

// Samples the sessions of this program: how old their open transaction is, at which moment. Proves that a slow gateway call
// does not keep a database transaction (and its locks) open.
async Task<List<(long t, long age)>> MeasureTx(Func<Task> work)
{
    var samples = new List<(long, long)>(); using var cts = new CancellationTokenSource(); var clock = Stopwatch.StartNew();
    var loop = Task.Run(async () =>
    {
        using var c = new SqlConnection(connectionString.Replace("momotest", "momotest-sampler")); await c.OpenAsync();
        while (!cts.IsCancellationRequested)
        {
            using var cmd = new SqlCommand("SELECT ISNULL(MAX(DATEDIFF(millisecond, at.transaction_begin_time, SYSDATETIME())), -1) FROM sys.dm_exec_sessions s JOIN sys.dm_tran_session_transactions st ON st.session_id = s.session_id JOIN sys.dm_tran_active_transactions at ON at.transaction_id = st.transaction_id WHERE s.program_name = 'momotest'", c);
            var age = Convert.ToInt64(await cmd.ExecuteScalarAsync());
            lock (samples) samples.Add((clock.ElapsedMilliseconds, age));
            await Task.Delay(80);
        }
    });
    await work(); await Task.Delay(250); cts.Cancel(); await loop; return samples;
}

var wanted = args.Length > 0 ? args.ToHashSet() : new HashSet<string> { "basic", "fencing", "failures", "ipn", "cancel", "race", "recovery", "perf" };
bool Run(string s) => wanted.Contains(s);

// =====================================================================================================================
if (Run("basic"))
{
    Section("BASIC: normal Create, cached PayUrl, immutable money and ids");
    Defaults();
    var (g, o, b) = await Checkout();
    var before = Snapshot(g); var p0 = P(g); var histBefore = int.Parse(Sql1($"SELECT COUNT(*) FROM LichSuDonHang WHERE MaDonHang={o}"));
    Check(p0.Status == "PENDING" && p0.PayUrl == null && p0.LeaseEnd == null && p0.Token == null && p0.Attempts == 0, "after checkout: PENDING, no PayUrl, no lease (the 'not started' state)");
    var r1 = await Create(g, b); var p1 = P(g);
    Check(r1.Ok && r1.PayUrl != null && gateway.Creates.Count == 1, "normal Create returns the PayUrl with exactly one gateway call", $"{r1}");
    Check(p1.Status == "PENDING" && p1.PayUrl == r1.PayUrl && p1.LeaseEnd == null && p1.Token == null && p1.Attempts == 1 && p1.Raw != null, "state after Create: PENDING + PayUrl saved, lease and token cleared, SoLanKhoiTao=1");
    Check(Orders(g) == "PENDING_PAYMENT/PENDING" && GroupPay(g) == "PENDING", "order and group payment status become PENDING (as before)", Orders(g));
    var r2 = await Create(g, b);
    Check(r2.Ok && r2.PayUrl == r1.PayUrl && gateway.Creates.Count == 1, "second Create returns the cached PayUrl and does NOT call MoMo again");
    Check(P(g).Attempts == 1, "cached answer does not start another attempt");
    Check(Snapshot(g) == before && p1.OrderId == p0.OrderId && p1.RequestId == p0.RequestId && p1.Amount == p0.Amount, "SoTien, orderId, requestId and the order money snapshots are unchanged by Create", $"{before} vs {Snapshot(g)}");
    Check(gateway.Creates[0].Order == p0.OrderId && gateway.Creates[0].Request == p0.RequestId && gateway.Creates[0].Amount == (long)p0.Amount, "the gateway received exactly the stored orderId/requestId/amount");
    Check(int.Parse(Sql1($"SELECT COUNT(*) FROM LichSuDonHang WHERE MaDonHang={o}")) == histBefore, "Create writes no order history");
    var stranger = await NewBuyer();
    var rs = await Create(g, stranger);
    Check(!rs.Ok && rs.Status == 404, "another buyer cannot start a payment for this group (404)", $"{rs}");
    // guards kept from the old Create
    var (gx, ox, bx) = await Checkout(1, null, "CASH");
    var rc = await Create(gx, bx);
    Check(!rc.Ok && rc.Status == 409, "Create for a CASH checkout is refused (409)", $"{rc}");
    var (gp, op, bp) = await Checkout(); await Notify(Ipn(gp, 0));
    var rp = await Create(gp, bp);
    Check(!rp.Ok && rp.Status == 409 && gateway.Creates.Count == 1, "Create for an already PAID group is refused (409) without calling MoMo", $"{rp}");
}

if (Run("basic"))
{
    Section("DOUBLE CLICK: concurrent Create calls must reach MoMo once");
    Defaults();
    var (g, o, b) = await Checkout();
    gateway.Script(new Beh("ok", 3000, "https://pay.test/dc"));
    var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Create(g, b)));
    Check(gateway.Creates.Count == 1, "5 concurrent Create calls -> exactly ONE gateway call", $"calls={gateway.Creates.Count}");
    Check(results.All(r => r.Ok && r.PayUrl == "https://pay.test/dc"), "all 5 callers receive the same PayUrl (the waiters get the cached link)", string.Join(" | ", results.Select(r => r.ToString())));
    Check(P(g).Attempts == 1 && P(g).Token == null, "one attempt recorded, lease released");

    Cfg("Payments:MomoInitiationWaitSeconds", 1);
    var (g2, o2, b2) = await Checkout();
    var calls0 = gateway.Creates.Count;
    gateway.Script(new Beh("ok", 3500, "https://pay.test/dc2"));
    var second = await Task.WhenAll(Create(g2, b2), Create(g2, b2), Create(g2, b2));
    Check(gateway.Creates.Count - calls0 == 1, "short wait: still exactly one gateway call", $"calls={gateway.Creates.Count - calls0}");
    Check(second.Count(r => r.Ok) == 1 && second.Count(r => !r.Ok && r.Code == "MOMO_INITIATING" && r.Status == 409 && r.RetryAfter >= 1) == 2, "the other callers get 409 MOMO_INITIATING with a retryAfter", string.Join(" | ", second.Select(r => r.ToString())));
    var again = await Create(g2, b2);
    Check(again.Ok && again.PayUrl == "https://pay.test/dc2" && gateway.Creates.Count - calls0 == 1, "retrying after the first finished returns the cached PayUrl, no second call");
    Defaults();
}

// =====================================================================================================================
if (Run("fencing"))
{
    Section("FENCING: a stale response must never overwrite the lease owner's result");
    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 2); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (g, o, b) = await Checkout();
    gateway.Script(new Beh("ok", 5000, "https://pay.test/A"), new Beh("ok", 0, "https://pay.test/B"));
    var a = Create(g, b);
    await Task.Delay(3400);                       // A's lease (2 s) has expired and A is still waiting for MoMo
    var tokenA = P(g).Token;
    var rb = await Create(g, b);                  // B claims with its own token and finishes at once
    var afterB = P(g);
    Check(rb.Ok && rb.PayUrl == "https://pay.test/B" && afterB.Attempts == 2 && tokenA != null, "B claims the expired lease, calls MoMo and saves its PayUrl (attempt 2)", $"{rb}");
    var ra = await a;
    var done = P(g);
    Check(done.PayUrl == "https://pay.test/B" && done.Raw != null && done.Raw.Contains("/B") && !done.Raw.Contains("/A"), "A's late response did NOT overwrite PayUrl or RawResponse", $"{done.PayUrl}");
    Check(ra.Ok && ra.PayUrl == "https://pay.test/B", "A answers with the payment's authoritative PayUrl (B's), not its own", $"{ra}");
    Check(gateway.Creates.Count == 2 && gateway.Creates[0].Order == gateway.Creates[1].Order && gateway.Creates[0].Request == gateway.Creates[1].Request, "both attempts used the SAME orderId and requestId");
    Check(done.Attempts == 2 && done.Token == null && done.LeaseEnd == null, "final: two attempts recorded, no lease left");

    Section("FENCING (2): A's response arrives while B still owns the payment and has no link yet");
    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 2); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (g2, o2, b2) = await Checkout();
    gateway.Script(new Beh("ok", 4000, "https://pay.test/A2"), new Beh("ok", 4000, "https://pay.test/B2"));
    var a2 = Create(g2, b2);
    await Task.Delay(2600);
    var b2t = Create(g2, b2);                      // claims; will finish ~6.6 s
    await Task.Delay(300);
    var tokenB = P(g2).Token;
    var ra2 = await a2;                            // A returns at ~4 s
    var mid = P(g2);
    Check(!ra2.Ok && ra2.Code == "MOMO_INITIATING", "A is told MOMO_INITIATING (B owns the payment)", $"{ra2}");
    Check(mid.PayUrl == null && mid.Raw == null && mid.Token == tokenB && tokenB != null, "A wrote nothing: no PayUrl, no RawResponse, B's token intact");
    var rb2 = await b2t;
    Check(rb2.Ok && rb2.PayUrl == "https://pay.test/B2" && P(g2).PayUrl == "https://pay.test/B2", "B finishes and its PayUrl is the one stored");

    Section("LEASE: boundary, and a slow Create nobody replaced");
    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 4); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (g3, o3, b3) = await Checkout();
    gateway.Script(new Beh("ok", 8500, "https://pay.test/slow"), new Beh("ok", 0, "https://pay.test/C"));
    var s3 = Create(g3, b3);
    await Task.Delay(2700);                        // lease - 1.3 s: still owned
    var early = await Create(g3, b3);
    Check(!early.Ok && early.Code == "MOMO_INITIATING" && gateway.Creates.Count == 1, "just BEFORE the lease ends: second Create is refused, MoMo not called again", $"{early}");
    await Task.Delay(2600);                        // lease + 1.3 s: expired
    var late = await Create(g3, b3);
    Check(late.Ok && late.PayUrl == "https://pay.test/C" && gateway.Creates.Count == 2, "just AFTER the lease ends: a new Create claims it and calls MoMo (same ids)", $"{late}");
    await s3;
    Check(P(g3).PayUrl == "https://pay.test/C", "the first, slower Create did not replace it");

    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 2); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (g4, o4, b4) = await Checkout();
    gateway.Script(new Beh("ok", 4000, "https://pay.test/late"));
    var r4 = await Create(g4, b4);
    Check(r4.Ok && P(g4).PayUrl == "https://pay.test/late" && gateway.Creates.Count == 1, "a Create slower than its lease, with nobody else claiming, still saves its own result (token unchanged)", $"{r4}");
    Defaults();
}

// =====================================================================================================================
if (Run("failures"))
{
    Section("FAILURES: nothing is lost, nothing is duplicated, ids never change");
    foreach (var (name, beh) in new[] { ("gateway exception (connection refused)", new Beh("throw")), ("gateway timeout (HttpClient.Timeout)", new Beh("timeout", 300)), ("response lost AFTER MoMo created the payment", new Beh("lost", 200)) })
    {
        Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 3); Cfg("Payments:MomoInitiationWaitSeconds", 0);
        var (g, o, b) = await Checkout(); var p0 = P(g);
        gateway.Script(beh);
        var r = await Create(g, b); var mid = P(g);
        Check(!r.Ok && r.Code == "MOMO_OUTCOME_UNKNOWN" && r.Status == 502, $"{name}: Create answers MOMO_OUTCOME_UNKNOWN", $"{r}");
        Check(mid.Status == "PENDING" && mid.PayUrl == null && mid.LeaseEnd != null && mid.Token != null && mid.Attempts == 1, $"{name}: state = INITIATING lease left to expire (PENDING, no PayUrl)", $"{mid}");
        Check(Orders(g) == "PENDING_PAYMENT/UNPAID" && GroupPay(g) == "UNPAID", $"{name}: orders still unpaid and untouched");
        var within = await Create(g, b);
        Check(!within.Ok && within.Code == "MOMO_INITIATING" && gateway.Creates.Count == 1, $"{name}: pressing pay again inside the lease does not call MoMo", $"{within}");
        await WaitPast(mid.LeaseEnd);
        var retry = await Create(g, b);
        Check(retry.Ok && retry.PayUrl != null && gateway.Creates.Count == 2, $"{name}: after the lease, the retry succeeds", $"{retry}");
        Check(gateway.Creates[0].Order == p0.OrderId && gateway.Creates[1].Order == p0.OrderId && gateway.Creates[0].Request == p0.RequestId && gateway.Creates[1].Request == p0.RequestId && gateway.Creates[1].Amount == (long)p0.Amount, $"{name}: the retry re-used the SAME orderId, requestId and amount");
        Check(P(g).Attempts == 2 && P(g).Token == null, $"{name}: attempts=2, lease cleared");
    }

    foreach (var (name, beh) in new[] { ("MoMo says 7000 (processing)", new Beh("code", 0, null, 7000, 422)), ("MoMo says 40 (duplicated requestId)", new Beh("code", 0, null, 40, 400)), ("MoMo says 41 (duplicated orderId)", new Beh("code", 0, null, 41, 400)), ("HTTP 500", new Beh("code", 0, null, 99, 500)), ("empty / non-JSON body", new Beh("badbody")), ("answer for a different amount", new Beh("mismatch")) })
    {
        Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 3); Cfg("Payments:MomoInitiationWaitSeconds", 0);
        var (g, o, b) = await Checkout();
        gateway.Script(beh);
        var r = await Create(g, b); var mid = P(g);
        Check(!r.Ok && r.Code == "MOMO_OUTCOME_UNKNOWN" && mid.PayUrl == null && mid.Token != null && mid.Raw == null, $"{name}: treated as unknown outcome, nothing saved", $"{r}");
    }

    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 30); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (gr, orr, br) = await Checkout();
    gateway.Script(new Beh("code", 0, null, 13, 400));
    var rr = await Create(gr, br); var pr = P(gr);
    Check(!rr.Ok && rr.Code == "MOMO_REJECTED" && rr.Status == 502 && pr.LeaseEnd == null && pr.Token == null && pr.Code == 13 && pr.PayUrl == null, "a definite refusal (13) frees the lease at once and records the code", $"{rr} {pr}");
    var rr2 = await Create(gr, br);
    Check(rr2.Ok && gateway.Creates.Count == 2, "the buyer can try again immediately after a refusal (same ids)", $"{rr2}");

    Section("TX2 FAILURE: MoMo answered but the result cannot be stored");
    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 3); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (gt, ot, bt) = await Checkout(); var pt0 = P(gt);
    gateway.Script(new Beh("longurl"));
    var rt = await Create(gt, bt); var pt = P(gt);
    Check(!rt.Ok && rt.Code == "MOMO_FINALIZE_FAILED" && rt.Status == 503, "answers MOMO_FINALIZE_FAILED (503)", $"{rt}");
    Check(pt.PayUrl == null && pt.Raw == null && pt.Status == "PENDING" && pt.Token != null && Orders(gt) == "PENDING_PAYMENT/UNPAID" && GroupPay(gt) == "UNPAID", "the failed save changed nothing; the lease stays (INITIATING -> stale)");
    await WaitPast(pt.LeaseEnd);
    var rt2 = await Create(gt, bt);
    Check(rt2.Ok && P(gt).PayUrl == rt2.PayUrl && gateway.Creates.Count == 2 && gateway.Creates[1].Order == pt0.OrderId && gateway.Creates[1].Request == pt0.RequestId, "the retry re-uses the same ids and completes", $"{rt2}");

    Section("STALE LEASE written by a process that died");
    Defaults(); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (gs, os, bs) = await Checkout();
    SqlX($"UPDATE GiaoDichThanhToan SET KhoiTaoDen=DATEADD(second,-30,SYSUTCDATETIME()), KhoiTaoToken=NEWID(), SoLanKhoiTao=1 WHERE MaNhomDonHang='{gs}'");
    var oldToken = P(gs).Token;
    var rs2 = await Create(gs, bs);
    Check(rs2.Ok && P(gs).Attempts == 2 && P(gs).Token == null && gateway.Creates.Count == 1, "a Create takes over an expired lease left by a crashed process and finishes it", $"{rs2}");
    SqlX($"UPDATE GiaoDichThanhToan SET PayUrl=NULL, RawResponse=NULL, KhoiTaoDen=DATEADD(second,40,SYSUTCDATETIME()), KhoiTaoToken=NEWID() WHERE MaNhomDonHang='{gs}'");
    var rs3 = await Create(gs, bs);
    Check(!rs3.Ok && rs3.Code == "MOMO_INITIATING" && gateway.Creates.Count == 1, "a live lease written by another instance is respected (no MoMo call)", $"{rs3}");
    Defaults();
}

// =====================================================================================================================
if (Run("ipn"))
{
    Section("IPN: during INITIATING, duplicates, wrong data");
    Defaults();
    var (g, o, b) = await Checkout(); var before = Snapshot(g);
    gateway.Script(new Beh("ok", 4000, "https://pay.test/ipn"));
    var create = Create(g, b);
    await Task.Delay(1200);
    var mid = P(g);
    Check(mid.LeaseEnd != null && mid.PayUrl == null, "precondition: payment is INITIATING (lease set, no PayUrl)");
    var ipn = Ipn(g, 0, 7001234567);
    Check(await Notify(ipn) == "204", "a valid success IPN is accepted while the payment is INITIATING (no PayUrl needed)");
    var paid = P(g);
    Check(paid.Status == "PAID" && paid.TransId == "7001234567" && paid.Token == null && paid.LeaseEnd == null && Orders(g) == "PENDING_CONFIRMATION/PAID" && GroupPay(g) == "PAID", "-> PAID, orders PENDING_CONFIRMATION/PAID, lease cleared", $"{paid.Status} {Orders(g)}");
    var rc = await create;
    var after = P(g);
    Check(!rc.Ok && rc.Status == 409, "the Create that returns later is told the group is settled (409), not given a link", $"{rc}");
    Check(after.Status == "PAID" && after.PayUrl == null && after.Raw == null && Orders(g) == "PENDING_CONFIRMATION/PAID" && GroupPay(g) == "PAID", "the late Create response did NOT downgrade PAID or write PayUrl/RawResponse", $"{after.Status}");
    Check(await Notify(ipn) == "204" && await Notify(ipn) == "204", "the same IPN again is accepted (idempotent)");
    var par = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Notify(ipn)));
    Check(par.All(x => x == "204") && Hist(o, "Verified MoMo IPN") == 1, "6 parallel duplicates: still one history row", $"{string.Join(",", par)} hist={Hist(o, "Verified MoMo IPN")}");
    Check(await Notify(Ipn(g, 0, 1234)) == "409", "same order, DIFFERENT transId -> 409 (not accepted)");
    Check(Refunds(g) == 0 && Snapshot(g) == before, "no refund, and money snapshots unchanged");
    Check(await Notify(Ipn(g, 0, badSig: true)) == "401", "invalid signature -> 401");
    Check(await Notify(Ipn(g, 0) with { Amount = 1 }) == "401", "tampered amount (signature no longer matches) -> 401");

    var (g2, o2, b2) = await Checkout(); await Create(g2, b2);
    var snap2 = Snapshot(g2);
    Check(await Notify(Ipn(g2, 1000)) == "204" && P(g2).Status == "PENDING" && Orders(g2) == "PENDING_PAYMENT/PENDING", "IPN 1000 (processing) changes nothing");
    Check(await Notify(Ipn(g2, 1006)) == "204" && P(g2).Status == "FAILED" && Orders(g2) == "CANCELLED/FAILED" && P(g2).Token == null, "IPN failure cancels the unpaid group exactly as before (FAILED)", $"{P(g2).Status} {Orders(g2)}");
    Check(Snapshot(g2).Split('|')[1] == snap2.Split('|')[1], "payment amount untouched");
}

// =====================================================================================================================
if (Run("cancel"))
{
    Section("BUYER CANCEL: the payment, not the order's copy of its status, decides");
    Defaults();
    var held0 = LotHeld();
    var (g, o, b) = await Checkout(2);
    Check(LotHeld() == held0 + 2, "precondition: checkout reserved 2 units");
    var snap = Snapshot(g); var amount = P(g).Amount;
    var (s1, m1) = await Cancel(b, o);
    Check(s1 == 200 && P(g).Status == "CANCELLED" && Orders(g) == "CANCELLED/FAILED" && GroupPay(g) == "FAILED" && LotHeld() == held0, "cancel BEFORE any Create (PENDING, never initiated): whole group cancelled, stock back once", $"{s1} {m1[..Math.Min(100, m1.Length)]} {Orders(g)} held={LotHeld()}");
    Check(Hist(o, "hủy") + Hist(o, "momo test") >= 1 && Sql1($"SELECT TOP 1 NguoiThucHienLoai FROM LichSuDonHang WHERE MaDonHang={o} ORDER BY MaLichSuDonHang DESC") == "BUYER", "history records the BUYER as the actor");
    Check(P(g).Amount == amount && Snapshot(g).Split('|')[1] == snap.Split('|')[1], "SoTien not changed by the cancel");
    var (s1b, _) = await Cancel(b, o);
    Check(s1b == 409 && LotHeld() == held0, "cancelling again is refused and releases nothing twice", $"{s1b}");

    // cancel while INITIATING
    var (g2, o2, b2) = await Checkout();
    var held2 = LotHeld() - 1;
    gateway.Script(new Beh("ok", 4000, "https://pay.test/cx"));
    var c2 = Create(g2, b2); await Task.Delay(1200);
    Check(P(g2).LeaseEnd != null && P(g2).PayUrl == null, "precondition: INITIATING");
    var (s2, m2) = await Cancel(b2, o2);
    var p2 = P(g2);
    Check(s2 == 200 && p2.Status == "CANCELLED" && p2.LeaseEnd == null && p2.Token == null && Orders(g2) == "CANCELLED/FAILED" && LotHeld() == held2, "cancel WHILE INITIATING: group cancelled, lease and token cleared, stock back once", $"{s2} {m2[..Math.Min(100, m2.Length)]} {Orders(g2)}");
    var r2 = await c2;
    var p2b = P(g2);
    Check(!r2.Ok && r2.Status == 409 && p2b.Status == "CANCELLED" && p2b.PayUrl == null && p2b.Raw == null && LotHeld() == held2, "the in-flight Create is discarded: no PayUrl, no RawResponse, stock not released twice", $"{r2}");

    // cancel after PayUrl, before PAID, then a late success IPN
    var (g3, o3, b3) = await Checkout(1); var held3 = LotHeld() - 1;
    var r3 = await Create(g3, b3);
    var (s3, m3) = await Cancel(b3, o3);
    Check(r3.Ok && s3 == 200 && P(g3).Status == "CANCELLED" && Orders(g3) == "CANCELLED/FAILED" && LotHeld() == held3, "cancel AFTER the PayUrl exists but before PAID: group cancelled, stock back once", $"{s3} {m3[..Math.Min(100, m3.Length)]}");
    var late = Ipn(g3, 0, 7009990001);
    Check(await Notify(late) == "204", "a LATE success IPN after CANCELLED is accepted");
    var pl = P(g3);
    Check(pl.Status == "PAID" && Orders(g3) == "CANCELLED/PAID" && Refunds(g3) == 1 && RefundSum(g3) == pl.Amount && LotHeld() == held3, "-> order NOT resurrected, HoanTien PENDING for exactly the amount paid, stock not released twice", $"{Orders(g3)} refunds={Refunds(g3)} sum={RefundSum(g3)} amount={pl.Amount}");
    Check(Sql1($"SELECT h.TrangThai FROM HoanTien h JOIN GiaoDichThanhToan p ON p.MaGiaoDich=h.MaGiaoDich WHERE p.MaNhomDonHang='{g3}'") == "PENDING", "the refund is PENDING (manual reconciliation)");
    Check(await Notify(late) == "204" && await Notify(late) == "204" && Refunds(g3) == 1 && LotHeld() == held3, "duplicate late IPN: still one refund, stock unchanged");

    // paid group cannot use the unpaid cancel
    var (g4, o4, b4) = await Checkout(); await Create(g4, b4); await Notify(Ipn(g4, 0));
    var (s4, m4) = await Cancel(b4, o4);
    Check(s4 == 409 && P(g4).Status == "PAID" && Orders(g4) == "PENDING_CONFIRMATION/PAID", "a PAID group is never cancelled by the unpaid path (409, refund workflow)", $"{s4} {m4[..Math.Min(100, m4.Length)]}");
    // CASH cancel unchanged
    var (g5, o5, b5) = await Checkout(1, null, "CASH"); var held5 = LotHeld() - 1;
    var (s5, _) = await Cancel(b5, o5);
    Check(s5 == 200 && Orders(g5).StartsWith("CANCELLED") && LotHeld() == held5, "CASH order cancel still works as before", $"{s5} {Orders(g5)}");
    // another buyer
    var (g6, o6, b6) = await Checkout(); var other = await NewBuyer();
    var (s6, _) = await Cancel(other, o6);
    Check(s6 == 404 && P(g6).Status == "PENDING", "another buyer cannot cancel it (404)", $"{s6}");

    // two stores: the whole checkout goes
    int lot2 = 0; try { lot2 = NewLot(23); } catch { }
    if (lot2 != 0)
    {
        var bm = await NewBuyer();
        await Call(HttpMethod.Put, "/api/cart/items", bm.Token, new { maLo = lot, soLuong = 1 }); await Call(HttpMethod.Put, "/api/cart/items", bm.Token, new { maLo = lot2, soLuong = 1 });
        var (sm, body) = await Call(HttpMethod.Post, "/api/orders/checkout", bm.Token, new { phuongThucThanhToan = "MOMO", maLoList = new[] { lot, lot2 }, stores = new object[] { new { maCuaHang = 1, loaiNhanHang = "DELIVERY", maDiaChi = bm.AddressId, loaiDichVu = "STANDARD" }, new { maCuaHang = 23, loaiNhanHang = "DELIVERY", maDiaChi = bm.AddressId, loaiDichVu = "STANDARD" } } });
        if (sm < 300)
        {
            var j = JsonDocument.Parse(body).RootElement; var gm = j.GetProperty("maNhomDonHang").GetGuid(); groupsMade.Add(gm);
            var ids = j.GetProperty("orders").EnumerateArray().Select(x => x.GetProperty("maDonHang").GetInt32()).ToList();
            var h1 = LotHeld(); var h2 = LotHeld(lot2);
            var (sc, _) = await Cancel(bm, ids[0]);
            Check(ids.Count == 2 && sc == 200 && P(gm).Status == "CANCELLED" && Orders(gm) == "CANCELLED/FAILED,CANCELLED/FAILED" && LotHeld() == h1 - 1 && LotHeld(lot2) == h2 - 1, "a 2-store checkout: cancelling ONE order cancels the WHOLE group and releases both stores' stock once", $"{Orders(gm)}");
        }
        else Console.WriteLine($"  skip 2-store case (checkout refused: {sm})");
    }
    else Console.WriteLine("  skip 2-store case (no second store lot)");
}

// =====================================================================================================================
if (Run("race"))
{
    Section("BUYER CANCEL vs IPN SUCCESS: many rounds, both orders of arrival");
    Defaults();
    var bad = new List<string>(); int cancelledWins = 0, ipnWins = 0;
    var buyer = await NewBuyer();
    for (var round = 0; round < 16; round++)
    {
        var held0 = LotHeld();
        var (g, o, _) = await Checkout(1, buyer);
        await Create(g, buyer); if (round % 4 == 3) SqlX($"UPDATE GiaoDichThanhToan SET PayUrl=NULL, KhoiTaoDen=DATEADD(second,-5,SYSUTCDATETIME()), KhoiTaoToken=NEWID() WHERE MaNhomDonHang='{g}'");
        var ipn = Ipn(g, 0);
        Task<(int, string)> cancel; Task<string> notify;
        if (round % 2 == 0) { cancel = Cancel(buyer, o); await Task.Delay(Random.Shared.Next(0, 25)); notify = Notify(ipn); }
        else { notify = Notify(ipn); await Task.Delay(Random.Shared.Next(0, 25)); cancel = Cancel(buyer, o); }
        var (cs, _) = await cancel; var ns = await notify;
        var p = P(g); var ord = Orders(g); var refunds = Refunds(g); var held = LotHeld();
        // Exactly one of two consistent outcomes.
        var paidAndKept = p.Status == "PAID" && ord == "PENDING_CONFIRMATION/PAID" && refunds == 0 && held == held0 + 1 && cs == 409;
        var cancelledThenPaid = p.Status == "PAID" && ord == "CANCELLED/PAID" && refunds == 1 && RefundSum(g) == p.Amount && held == held0 && cs == 200;
        if (ns != "204") bad.Add($"round {round}: IPN answered {ns}");
        else if (paidAndKept) ipnWins++;
        else if (cancelledThenPaid) cancelledWins++;
        else bad.Add($"round {round}: cancel={cs} ipn={ns} payment={p.Status} orders={ord} refunds={refunds} held {held0}->{held}");
    }
    Check(bad.Count == 0, $"16 rounds: every outcome consistent (IPN won {ipnWins}, cancel won {cancelledWins}); no missing refund, no double stock release, no CANCELLED order with an unreconciled PAID payment", string.Join(" ; ", bad));
}

// =====================================================================================================================
if (Run("recovery"))
{
    Section("RECOVERY WORKER (safe mode)");
    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 2); Cfg("Payments:MomoInitiationWaitSeconds", 0);
    var (g, o, b) = await Checkout();
    gateway.Script(new Beh("throw"));
    await Create(g, b);                                   // INITIATING, then stale
    await WaitPast(P(g).LeaseEnd);
    var snapBefore = Snapshot(g); var p0 = P(g); var creates = gateway.Creates.Count;
    Check(p0.PayUrl == null && p0.LeaseEnd < DateTime.UtcNow && p0.LastReconcile == null, "precondition: INIT_STALE (lease over, no PayUrl, never reconciled)");

    // Query SUCCESS must NOT change anything
    QuietOthers(g);
    gateway.QueryHandler = (order, amount) => FakeGateway.Json(200, new { resultCode = 0, message = "Successful.", orderId = order, amount, transId = 7011112222, responseTime = 1 });
    var queried = await Recover();
    var p1 = P(g);
    var mine = gateway.Queries.Where(q => q.Order == p0.OrderId).ToList();
    Check(mine.Count == 1 && mine[0].Request != p0.RequestId && Guid.TryParse(mine[0].Request, out _), "worker queried MoMo once, with its own requestId (not the payment's)", $"queries={mine.Count}");
    Check(p1.Status == "PENDING" && p1.TransId == null && p1.PayUrl == null && Orders(g) == "PENDING_PAYMENT/UNPAID" && GroupPay(g) == "UNPAID", "Query SUCCESS does NOT mark the payment PAID, nor the orders / group", $"{p1.Status} {Orders(g)}");
    Check(p1.LastReconcile != null && p1.LeaseEnd == p0.LeaseEnd && p1.Token == p0.Token && p1.Attempts == p0.Attempts, "only LanDoiSoatCuoi was written; lease, token and attempts untouched");
    Check(Refunds(g) == 0 && Sql1($"SELECT COUNT(*) FROM SoCaiVi WHERE MaDonHang={o}") == "0" && Sql1($"SELECT COUNT(*) FROM SuDungKhuyenMai WHERE MaDonHang={o} AND TrangThai<>'RESERVED'") == "0" && Sql1($"SELECT COUNT(*) FROM ThongBao WHERE Loai='DON_HANG_MOI' AND DuLieu LIKE '%{o}%'") == "0", "no ledger, voucher commit, refund or seller notification from a Query SUCCESS");
    Check(Snapshot(g) == snapBefore && gateway.Creates.Count == creates, "money snapshots unchanged and Create NOT called");
    var again = await Recover();
    Check(gateway.Queries.Count(q => q.Order == p0.OrderId) == 1, "a second pass inside the reconcile interval does not query again");

    // every ambiguous / unknown query answer: no Create, no state change
    var cases = new (string name, Func<string, long, MomoGatewayResult> h)[]
    {
        ("not found (42)", (o2, a) => FakeGateway.Json(200, new { resultCode = 42, message = "orderId not found" })),
        ("processing (9000)", (o2, a) => FakeGateway.Json(200, new { resultCode = 9000, message = "authorized" })),
        ("7000", (o2, a) => FakeGateway.Json(200, new { resultCode = 7000, message = "processing" })),
        ("duplicated requestId (40)", (o2, a) => FakeGateway.Json(200, new { resultCode = 40 })),
        ("duplicated orderId (41)", (o2, a) => FakeGateway.Json(200, new { resultCode = 41 })),
        ("HTTP 500", (o2, a) => FakeGateway.Json(500, new { resultCode = 99 })),
        ("empty body", (o2, a) => new MomoGatewayResult(200, null)),
        ("amount differs", (o2, a) => FakeGateway.Json(200, new { resultCode = 0, amount = a + 1 })),
        ("exception", (o2, a) => throw new HttpRequestException("network down (simulated)")),
    };
    foreach (var (name, h) in cases)
    {
        SqlX($"UPDATE GiaoDichThanhToan SET LanDoiSoatCuoi=NULL WHERE MaNhomDonHang='{g}'"); QuietOthers(g);
        gateway.QueryHandler = h; var q0 = gateway.Queries.Count; var c0 = gateway.Creates.Count;
        await Recover(); var px = P(g);
        Check(gateway.Queries.Count == q0 + 1 && gateway.Creates.Count == c0 && px.Status == "PENDING" && px.PayUrl == null && px.LastReconcile != null && Orders(g) == "PENDING_PAYMENT/UNPAID" && px.Token == p0.Token, $"Query {name}: queried once, Create NOT called, nothing changed", $"queries+{gateway.Queries.Count - q0} creates+{gateway.Creates.Count - c0} {px.Status}");
    }

    // a payment that is not stale is left alone; one past its deadline is not queried and is expired by the sweeper
    Defaults(); Cfg("Payments:MomoInitiationLeaseSeconds", 30);
    var (gf, of, bf) = await Checkout(); gateway.Script(new Beh("throw")); await Create(gf, bf);
    var qf = gateway.Queries.Count; QuietOthers(gf); await Recover();
    Check(gateway.Queries.Count == qf, "a Create still inside its lease is NOT queried by the worker");

    Cfg("Payments:MomoInitiationLeaseSeconds", 2);
    var heldE = LotHeld();
    var (ge, oe, be) = await Checkout(); var heldAfter = LotHeld();
    gateway.Script(new Beh("throw")); await Create(ge, be); await WaitPast(P(ge).LeaseEnd);
    SqlX($"UPDATE GiaoDichThanhToan SET ThoiGianHetHan=DATEADD(minute,-1,SYSUTCDATETIME()) WHERE MaNhomDonHang='{ge}'"); QuietOthers(ge);
    var qe = gateway.Queries.Count(q => q.Order == P(ge).OrderId);
    await Task.WhenAll(Recover(), Sweep(), Sweep());
    var pe = P(ge);
    Check(pe.Status == "EXPIRED" && Orders(ge) == "CANCELLED/FAILED" && LotHeld() == heldAfter - 1 && pe.Token == null && pe.LeaseEnd == null, "expiry (120 min rule) wins over recovery: sweeper expires the stale payment and releases stock exactly once", $"{pe.Status} {Orders(ge)} held={LotHeld()}");
    Check(gateway.Queries.Count(q => q.Order == pe.OrderId) == qe, "an expired payment is not queried");
    var lateIpn = Ipn(ge, 0, 7020000003);
    Check(await Notify(lateIpn) == "204" && Refunds(ge) == 1 && RefundSum(ge) == pe.Amount && Orders(ge) == "CANCELLED/PAID", "late IPN after expiry: refund for the exact amount, order not resurrected");
    Defaults();
}

// =====================================================================================================================
if (Run("perf"))
{
    Section("TRANSACTION LENGTH vs MOMO LATENCY (the point of the change)");
    foreach (var delay in new[] { 1000, 5000, 10000 })
    {
        Defaults();
        var (g, o, b) = await Checkout();
        gateway.Script(new Beh("ok", delay, "https://pay.test/perf"));
        Res res = default!;
        var samples = await MeasureTx(async () => res = await Create(g, b));
        var maxAge = samples.Max(s => s.age);
        var mid = samples.Where(s => s.t > 1500 && s.t < delay - 800).ToList();
        Check(res.Ok && res.Ms >= delay, $"gateway {delay / 1000}s: Create ok ({res.Ms} ms)", $"{res}");
        Check(maxAge < 2500, $"gateway {delay / 1000}s: longest open DB transaction observed = {maxAge} ms (the HTTP call took {delay} ms)", $"{maxAge}");
        if (delay >= 5000)
            Check(mid.Count > 3 && mid.All(s => s.age < 0), $"gateway {delay / 1000}s: NO open transaction at any of {mid.Count} samples taken while MoMo was being called", $"open at {string.Join(",", mid.Where(s => s.age >= 0).Select(s => s.t + "ms/age" + s.age))}");
    }

    Section("SAME-LOT CHECKOUT while a Create waits 10 s for MoMo");
    Defaults();
    var (gp, op, bp) = await Checkout(); var other = await NewBuyer();
    var (gi, oi, bi) = await Checkout(); await Create(gi, bi);          // a second payment whose IPN will arrive meanwhile
    gateway.Script(new Beh("ok", 10000, "https://pay.test/perf2"));
    var probes = new List<string>(); long checkoutMs = 0, ipnMs = 0, readMs = 0; int checkoutStatus = 0; string ipnRes = ""; string checkoutBody = "";
    var create = Task.Run(() => Create(gp, bp));
    await Task.Delay(1000);
    var sw = Stopwatch.StartNew();
    await Task.WhenAll(
        Task.Run(async () => { var s = Stopwatch.StartNew(); await Call(HttpMethod.Put, "/api/cart/items", other.Token, new { maLo = lot, soLuong = 1 }); var (st, body) = await Call(HttpMethod.Post, "/api/orders/checkout", other.Token, new { phuongThucThanhToan = "CASH", maLoList = new[] { lot }, stores = new object[] { new { maCuaHang = 1, loaiNhanHang = "DELIVERY", maDiaChi = other.AddressId, loaiDichVu = "STANDARD" } } }); checkoutMs = s.ElapsedMilliseconds; checkoutStatus = st; checkoutBody = body; }),
        Task.Run(async () => { var s = Stopwatch.StartNew(); ipnRes = await Notify(Ipn(gi, 0)); ipnMs = s.ElapsedMilliseconds; }),
        Task.Run(async () => { var s = Stopwatch.StartNew(); await Call(HttpMethod.Get, $"/api/payments/groups/{gp}", bp.Token); readMs = s.ElapsedMilliseconds; }));
    var cr = await create;
    Console.WriteLine($"    during the 10 s MoMo call: another buyer's checkout of the SAME lot {checkoutMs} ms (HTTP {checkoutStatus}); an IPN for another group {ipnMs} ms ({ipnRes}); reading this payment {readMs} ms; Create total {cr.Ms} ms");
    Check(cr.Ok && checkoutStatus < 300 && checkoutMs < 3000, "the same-lot checkout is NOT blocked by the MoMo call (previously ~9.5 s)", $"{checkoutMs} ms {checkoutStatus} {checkoutBody[..Math.Min(80, checkoutBody.Length)]}");
    Check(ipnRes == "204" && ipnMs < 3000 && readMs < 3000, "an IPN for another group and a read of the same payment are not blocked either", $"ipn {ipnMs} read {readMs}");
    Defaults();
}

SqlX($"UPDATE GiaoDichThanhToan SET KhoiTaoDen=NULL, KhoiTaoToken=NULL WHERE KhoiTaoDen IS NOT NULL AND PayUrl IS NULL AND MaNhomDonHang IN ({string.Join(",", groupsMade.Select(x => $"'{x}'").DefaultIfEmpty("'00000000-0000-0000-0000-000000000000'"))})");
Console.WriteLine($"\nMOMO TESTS: {passed} passed, {failed} failed");
return failed == 0 ? 0 : 1;

// =====================================================================================================================
sealed record Beh(string Kind, int DelayMs = 0, string? PayUrl = null, int Rc = 0, int Http = 200);
sealed record Call2(string Order, string Request, long Amount);
sealed record QueryCall(string Order, string Request);
sealed record Res(bool Ok, int Status, string? Code, string? PayUrl, int? RetryAfter, long Ms, string? Message = null);
sealed record Pay(string Status, string? PayUrl, DateTime? LeaseEnd, Guid? Token, int Attempts, DateTime? LastReconcile, decimal Amount, string OrderId, string RequestId, string? Raw, int? Code, string? TransId);
sealed record Buyer(string Token, int AddressId, int Id);

sealed class FakeGateway : IMomoGatewayClient
{
    public readonly List<Call2> Creates = new();
    public readonly List<QueryCall> Queries = new();
    private readonly Queue<Beh> script = new();
    private readonly Dictionary<string, string> momoSide = new();           // orderId -> payUrl: what MoMo would remember
    public Func<string, long, MomoGatewayResult> QueryHandler = (_, _) => Json(200, new { resultCode = 42, message = "not found" });
    public void Script(params Beh[] b) { lock (script) foreach (var x in b) script.Enqueue(x); }
    public void Reset() { lock (script) { script.Clear(); Creates.Clear(); Queries.Clear(); momoSide.Clear(); } QueryHandler = (_, _) => Json(200, new { resultCode = 42, message = "not found" }); }
    public static MomoGatewayResult Json(int http, object body) => new(http, JsonSerializer.SerializeToElement(body));

    public async Task<MomoGatewayResult> CreatePayment(string endpoint, object payload, CancellationToken ct)
    {
        var p = JsonSerializer.SerializeToElement(payload);
        var order = p.GetProperty("orderId").GetString()!; var request = p.GetProperty("requestId").GetString()!; var amount = p.GetProperty("amount").GetInt64();
        Beh b;
        lock (script) { Creates.Add(new Call2(order, request, amount)); b = script.Count > 0 ? script.Dequeue() : new Beh("ok"); }
        if (b.DelayMs > 0) await Task.Delay(b.DelayMs, ct);
        string UrlFor() { lock (script) { if (b.PayUrl != null) { momoSide[order] = b.PayUrl; return b.PayUrl; } if (!momoSide.TryGetValue(order, out var u)) momoSide[order] = u = "https://test-payment.momo.vn/pay/" + request; return u; } }
        object Ok(long amt, string url) => new { partnerCode = "TESTPARTNER", orderId = order, requestId = request, amount = amt, resultCode = 0, message = "Successful.", responseTime = 1, payUrl = url, deeplink = "momo://x", qrCodeUrl = "momo://qr" };
        switch (b.Kind)
        {
            case "ok": return Json(200, Ok(amount, UrlFor()));
            case "mismatch": return Json(200, Ok(amount + 1, UrlFor()));
            case "longurl": return Json(200, Ok(amount, "https://pay.test/" + new string('x', 2500)));
            case "lost": UrlFor(); throw new HttpRequestException("response lost after MoMo created the payment (simulated)");
            case "throw": throw new HttpRequestException("connection refused (simulated)");
            case "timeout": throw new TaskCanceledException("The request was canceled due to the configured HttpClient.Timeout (simulated)");
            case "code": return Json(b.Http, new { partnerCode = "TESTPARTNER", requestId = request, resultCode = b.Rc, message = "simulated", responseTime = 1 });
            case "badbody": return new MomoGatewayResult(200, null);
            default: throw new InvalidOperationException(b.Kind);
        }
    }

    public Task<MomoGatewayResult> QueryPayment(string endpoint, object payload, CancellationToken ct)
    {
        var p = JsonSerializer.SerializeToElement(payload);
        var order = p.GetProperty("orderId").GetString()!; var request = p.GetProperty("requestId").GetString()!;
        long amount; lock (script) { Queries.Add(new QueryCall(order, request)); amount = Creates.LastOrDefault(c => c.Order == order)?.Amount ?? 0; }
        return Task.FromResult(QueryHandler(order, amount));
    }
}

sealed class Env : IHostEnvironment
{
    public string EnvironmentName { get; set; } = "Development"; public string ApplicationName { get; set; } = "momo-tests";
    public string ContentRootPath { get; set; } = Directory.GetCurrentDirectory(); public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
}
