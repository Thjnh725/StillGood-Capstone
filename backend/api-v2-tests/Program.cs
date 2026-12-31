using StillGood.Api.V2;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain.Pricing;
using StillGood.Api.V2.DTOs.Payments;
using StillGood.Api.V2.Integrations.MoMo;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using System.Reflection;
using Microsoft.Extensions.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using System.Text.Json;
if (args.Contains("--withdrawal-page-audit")) { await WithdrawalPageTests.Run(); return; }
if (args.Contains("--delivery-proof-edit-audit")) { DeliveryProofEditTests.Run(); return; }
if (args.Contains("--seller-order-list-audit")) { await SellerOrderListTests.Run(); return; }
if (args.Contains("--shipping-read-audit")) { await ShippingReadAuditTests.Run(); return; }
if (args.Contains("--review-scope-audit")) { ReviewScopeTests.Run(); return; }
if (args.Contains("--query-perf-audit")) { await StillGood.Api.V2.Tests.QueryPerformanceAudit.Run(); return; }
if (args.Contains("--analytics-rules")) { DashboardAnalyticsTests.Rules(); return; }
if (args.Contains("--analytics-local")) { try { await DashboardAnalyticsTests.Local(); } catch (Exception e) { Console.Error.WriteLine(e); Environment.ExitCode = 1; } return; }
if (args.Contains("--expiry-value-rules")) { ExpiryValueTests.Run(); return; }
if (args.Contains("--fulfillment-rollout-rules")) { FulfillmentRolloutTests.Rules(); return; }
if (args.Contains("--fulfillment-rules")) { FulfillmentTests.Rules(); return; }
if (args.Contains("--apply-expiry-metadata-migration")) { await ExpiryValueTests.ApplyConfiguredMigration(); return; }
if (args.Contains("--voucher-expiry-rules")) { VoucherExpiryTests.Rules(); return; }
if (args.Contains("--apply-voucher-expiry-migration")) { await VoucherExpiryTests.ApplyConfiguredMigration(); return; }
if (args.Contains("--auth-session-rules")) { AuthSessionTests.Run(); return; }
if (args.Contains("--wallet-freeze-local")) { await WalletFreezeTests.Run(); return; }
if (args.Contains("--wallet-freeze-rules")) { WalletFreezeTests.PolicyRules(); return; }
if (args.Contains("--product-unit-rules")) { ProductUnitTests.Rules(); return; }
if (args.Contains("--product-unit-local")) { await ProductUnitTests.Local(); return; }
if (args.Contains("--product-unit-audit-dev")) { await ProductUnitTests.AuditDevelopment(); return; }
if (args.Contains("--inventory-expiry-local")) { InventoryExpiryTests.Rules(); await InventoryExpiryTests.LocalDatabase(); return; }
if (args.Contains("--inventory-expiry-rules")) { InventoryExpiryTests.Rules(); return; }
if (args.Contains("--dotenv-audit")) { DotEnvTests.Run(); return; }
if (args.Contains("--product-verification-audit")) { ProductVerificationTests.Run(); return; }
if (args.Contains("--assistant-proxy-audit")) { await AssistantProxyTests.Run(); return; }
if (args.Contains("--notification-events-audit")) { await NotificationEventTests.Run(); return; }
if (args.Contains("--shipping-area-audit")) { ShippingAreaTests.Run(); return; }
if (args.Contains("--voucher-cost-audit")) { VoucherCostTests.Run(); return; }
if (args.Contains("--violation-consistency-audit")) { ViolationConsistencyTests.Run(); return; }
if (args.Contains("--returned-goods-policy-audit")) { ReturnedGoodsPolicyTests.Run(); return; }
if (args.Contains("--voucher-rules-audit")) { VoucherValidationTests.Run(); return; }
if (args.Contains("--catalog-optimization-audit")) { await CatalogOptimizationTests.Run(args.Contains("--local-sql")); return; }
if (args.Contains("--chat-audit")) { try { await ChatTests.Run(); } catch (Exception e) { Console.Error.WriteLine("Chat audit failed: " + e.GetType().Name); Environment.ExitCode = 1; } return; }
if (args.Contains("--chat-live-fixture")) { try { await ChatTests.Run(live: true); } catch (Exception e) { Console.Error.WriteLine("Chat fixture failed: " + e.GetType().Name); Environment.ExitCode = 1; } return; }
if (args.Contains("--credentials-audit")) { try { await CredentialTests.Run(args.Contains("--existing-accounts")); } catch (Exception e) { Console.Error.WriteLine(e.GetType().Name + ": " + e.Message); Environment.ExitCode = 1; } return; }
if (args.Contains("--seller-resubmit-audit")) { try { await SellerResubmissionTests.Run(); } catch (Exception e) { Console.Error.WriteLine(e); Environment.ExitCode = 1; } return; }
if (args.Contains("--query-transaction-audit")) { try { await QueryTransactionTests.Run(); } catch (Exception e) { Console.Error.WriteLine(e); Environment.ExitCode = 1; } return; }
if (args.Contains("--query-audit")) { try { await QueryAuditTests.Run(); await QueryPhase2ReadTests.Run(); } catch (Exception e) { Console.Error.WriteLine(e); Environment.ExitCode = 1; } return; }
if (args.Contains("--uploads-only")) { await UploadTests.Run(); return; }
if (args.Contains("--password-reset-only")) { PasswordResetTests.Run(); return; }
static void Check(bool condition, string name) { if (!condition) throw new Exception(name); Console.WriteLine($"PASS {name}"); }
var now = new DateTime(2026, 9, 15, 0, 0, 0, DateTimeKind.Utc);
var product = new SanPham { GiaGoc = 100000 };
var lot = new LoSanPham { NgayNhap = now.AddDays(-5), HanSuDung = now.AddDays(5), PhanTramGiamToiThieu = 10, PhanTramGiamToiDa = 50, TuDongDieuChinhGia = true, TrangThai = "ACTIVE", SoLuongTon = 10 };
Check(Pricing.Calculate(product, lot, now).GiaBan == 70000, "automatic midpoint price");
lot.TuDongDieuChinhGia = false; lot.PhanTramGiamThuCong = 25;
Check(Pricing.Calculate(product, lot, now).GiaBan == 75000, "manual percent");
lot.GiaBanThuCong = 60000;
Check(Pricing.Calculate(product, lot, now).PhanTramGiam == 40, "manual price");
Check(Pricing.Sellable(lot, now), "available lot"); lot.HanSuDung = now;
Check(!Pricing.Sellable(lot, now), "expired lot blocked");
lot.HanSuDung = now.AddDays(2); lot.LaGiaiCuuTrongNgay = true; lot.ThoiGianGiaiCuuKetThuc = now;
Check(!Pricing.Sellable(lot, now), "rescue deadline blocked");
Check(!JsonSerializer.Serialize(new NguoiMua { MatKhauHash = "secret" }).Contains("secret"), "password hash hidden");
using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer("Server=localhost;Database=NotConnected;Integrated Security=true;TrustServerCertificate=true").Options);
Check(db.Model.GetEntityTypes().Count() == 52, "52 mapped entities including persistent authentication sessions");
foreach (var entity in db.Model.GetEntityTypes())
{
    Check(entity.FindPrimaryKey() != null, $"primary key {entity.GetTableName()}");
    var version = entity.FindProperty("RowVersion");
    if (version != null) Check(version.IsConcurrencyToken && version.ValueGenerated == ValueGenerated.OnAddOrUpdate, $"rowversion {entity.GetTableName()}");
}
Check(db.Model.FindEntityType(typeof(ChiTietDonHang))!.FindProperty("ThanhTien")!.ValueGenerated == ValueGenerated.OnAddOrUpdate, "computed order total");
var expected = JsonSerializer.Deserialize<Dictionary<string, string[]>>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "expected-columns.json")))!;
expected["KhuyenMai"] = expected["KhuyenMai"].Append("NhomHanSuDung").Distinct().ToArray();
expected["LoSanPham"] = expected["LoSanPham"].Concat(new[] { "LoaiHanSuDung", "NgayHanSuDungTrenNhan", "MaChinhSachHanSuDung" }).Distinct().ToArray();
expected["BaoCaoDanhGia"] = ["MaBaoCao", "MaDanhGia", "MaNguoiMua", "LyDo", "TrangThai", "MaNhanVien", "KetQua", "NgayTao", "NgayXuLy"];
foreach (var entity in db.Model.GetEntityTypes())
{
    var table = StoreObjectIdentifier.Table(entity.GetTableName()!, "dbo");
    var names = entity.GetProperties().Select(p => p.GetColumnName(table)!).Order().ToArray();
    Check(names.SequenceEqual(expected[entity.GetTableName()!].Order()), $"SQL V2 columns {entity.GetTableName()}");
}
Console.WriteLine("All tests passed; no database connection made.");
var ipn = new MomoIpn("partner", "order", "request", 100000, "StillGood", "momo_wallet", 123, 0, "Successful", "qr", 1234567890, "", "");
var raw = MomoSignatures.NotificationRaw("access", ipn);
Check(MomoSignatures.Hash(new string('\u000b', 20), "Hi There") == "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7", "HMAC SHA256 known vector");
var signature = MomoSignatures.Hash("test-key", raw);
Check(MomoSignatures.Verify("test-key", raw, signature), "valid MoMo signature");
Check(!MomoSignatures.Verify("test-key", MomoSignatures.NotificationRaw("access", ipn with { Amount = 1 }), signature), "tampered MoMo amount rejected");
Check(!MomoSignatures.Verify("test-key", raw, "invalid"), "malformed MoMo signature rejected");
var assembly = typeof(V2DbContext).Assembly;
var shippingConfig = new Microsoft.Extensions.Configuration.ConfigurationBuilder()
    .AddInMemoryCollection(new Dictionary<string, string?> { ["Shipping:Standard:Enabled"] = "true" })
    .Build();
var shipping = new StillGood.Api.V2.Services.Implementations.ShippingService(db, shippingConfig, new NoOpCarrierClient(), null!);
var methods = JsonSerializer.SerializeToElement(shipping.Methods());
Check(methods.EnumerateArray().Single(x => x.GetProperty("Code").GetString() == "STANDARD").GetProperty("Enabled").GetBoolean(), "standard method follows configuration");
Check(!methods.EnumerateArray().Single(x => x.GetProperty("Code").GetString() == "EXPRESS").GetProperty("Enabled").GetBoolean(), "express is not enabled by standard delivery configuration");
shippingConfig["Shipping:Express:Enabled"] = "true";
Check(JsonSerializer.SerializeToElement(shipping.Methods())[0].GetProperty("Enabled").GetBoolean(), "express can be enabled independently");
var checkoutRequest = JsonSerializer.Deserialize<StillGood.Api.V2.DTOs.Orders.CheckoutRequest>("{\"LoaiNhanHang\":\"DELIVERY\",\"MaDiaChi\":1,\"LoaiDichVu\":\"EXPRESS\"}")!;
Check(checkoutRequest.MaDVVC == null && checkoutRequest.LoaiDichVu == "EXPRESS", "checkout accepts method without carrier");
var validationResults = new List<System.ComponentModel.DataAnnotations.ValidationResult>();
var invalidCheckout = checkoutRequest with { LoaiDichVu = "UNKNOWN" };
var methodValidation = typeof(StillGood.Api.V2.DTOs.Orders.CheckoutRequest).GetConstructors()
    .Single(c => c.IsPublic).GetParameters().Single(p => p.Name == "LoaiDichVu")
    .GetCustomAttributes<System.ComponentModel.DataAnnotations.ValidationAttribute>();
Check(!System.ComponentModel.DataAnnotations.Validator.TryValidateValue(invalidCheckout.LoaiDichVu, new System.ComponentModel.DataAnnotations.ValidationContext(invalidCheckout), validationResults, methodValidation), "unknown delivery method rejected");
var controllers = assembly.GetTypes().Where(t => !t.IsAbstract && typeof(ControllerBase).IsAssignableFrom(t)).ToArray();
Check(controllers.Length >= 23, "at least 23 separate controllers");
// CarrierController is the carrier-facing webhook endpoint: it checks signed requests itself and reads the outbox directly.
// FilesController streams blobs and checks private-document access itself, so it reads the context directly as well.
foreach (var controller in controllers.Where(c => c.Name is not ("CarrierController" or "FilesController")))
{
    Check(controller.GetConstructors().SelectMany(c => c.GetParameters()).All(p => p.ParameterType.IsInterface), $"controller depends on interfaces: {controller.Name}");
    Check(!controller.GetFields(BindingFlags.Instance | BindingFlags.NonPublic).Any(f => typeof(DbContext).IsAssignableFrom(f.FieldType)), $"controller has no DbContext: {controller.Name}");
}
Check(!assembly.GetTypes().Any(t => t.Name == "MarketplaceService"), "god service removed");
var actualRoutes = new List<string>();
foreach (var controller in controllers)
{
    // PickupSlotsController declares its full routes on the actions and has no class-level route.
    var routes = controller.GetCustomAttributes<RouteAttribute>().Select(r => r.Template ?? "").DefaultIfEmpty("").ToArray();
    var classAuthorization = controller.GetCustomAttribute<AuthorizeAttribute>();
    foreach (var method in controller.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly))
    {
        var authorization = method.GetCustomAttribute<AuthorizeAttribute>();
        foreach (var http in method.GetCustomAttributes<HttpMethodAttribute>())
            foreach (var verb in http.HttpMethods)
            foreach (var route in routes)
            {
                actualRoutes.Add(string.Join("|", verb, string.IsNullOrEmpty(http.Template) ? route : route.Length == 0 ? http.Template : route + "/" + http.Template,
                    classAuthorization?.Roles ?? "", authorization?.Roles ?? "", classAuthorization != null ? "1" : "0",
                    authorization != null ? "1" : "0", method.GetCustomAttribute<AllowAnonymousAttribute>() != null ? "1" : "0",
                    method.Name, string.Join(",", method.GetParameters().Select(p => p.Name))));
            }
    }
}
Check(actualRoutes.Count >= 47, "HTTP route inventory is complete");
Check(actualRoutes.Contains("POST|api/ai-chat|||0|0|0|Chat|body,ct"), "AI gateway route is inventoried");
Check(actualRoutes.Contains("POST|api/ai/chat|||0|0|0|Chat|body,ct"), "legacy AI alias is inventoried");
Check(actualRoutes.Contains("POST|api/auth/register/seller||Buyer|0|1|0|Seller|r,ct"), "seller registration requires Buyer");
Check(actualRoutes.Contains("POST|api/auth/seller-session||Buyer|0|1|0|SellerSession|ct"), "seller session requires Buyer");

Check(actualRoutes.Contains("GET|api/stores/{id:int}|||0|0|0|PublicDetail|id,ct"), "public storefront route");
Check(actualRoutes.Contains("GET|api/stores/{id:int}/products|||0|0|0|PublicProducts|id,search,categoryId,page,pageSize,ct"), "public store products route with scoped pagination");
var storefront = new StillGood.Api.V2.Services.Implementations.StoreService(db, null!);
var visibleStoreQuery = (IQueryable<CuaHang>)storefront.GetType().GetProperty("PublicStores", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(storefront)!;
var storeSql = visibleStoreQuery.ToQueryString();
Check(storeSql.Contains("APPROVED") && storeSql.Contains("TrangThaiTaiKhoan"), "store visibility checks seller approval and account status");
var sellableQuery = (IQueryable<SanPham>)storefront.GetType().GetMethod("SellableStoreProducts", BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(storefront, [now])!;
var productSql = sellableQuery.Where(p => p.MaCuaHang == 123 && p.MaDanhMuc == 7).ToQueryString();
Check(productSql.Contains("HanSuDung") && productSql.Contains("SoLuongTon") && productSql.Contains("ThoiGianGiaiCuuKetThuc"), "store products translate expiry, inventory and rescue visibility filters to SQL");
Check(productSql.Contains("123") && productSql.Contains("7"), "store and category restrictions stay in SQL");
var publicFields = typeof(StillGood.Api.V2.DTOs.Stores.StorefrontResponse).GetProperties().Select(p => p.Name).ToArray();
Check(!publicFields.Contains("MaSoThue") && !publicFields.Contains("HinhAnhGiayPhep") && !publicFields.Contains("MaNguoiBan"), "public storefront excludes private seller fields");
await FeedbackTests.Run(db);
await CategoryManagementTests.Run();
var pickupAppointment = now.AddHours(1);
var pickupExpiry = now.AddHours(6);
var pickupLots = new[] {
    new LoSanPham { HanSuDung = pickupExpiry },
    new LoSanPham { HanSuDung = now.AddHours(10), LaGiaiCuuTrongNgay = true, ThoiGianGiaiCuuKetThuc = now.AddHours(3) }
};
var pickupDeadline = StillGood.Api.V2.Domain.PickupRules.Deadline(pickupLots);
Check(pickupDeadline == now.AddHours(3), "pickup deadline uses earliest expiry or rescue cutoff across lots");
Check(StillGood.Api.V2.Domain.PickupRules.EffectiveDeadline(pickupAppointment, pickupAppointment, pickupDeadline) > pickupAppointment, "legacy appointment deadline permits late pickup before product cutoff");
Check(StillGood.Api.V2.Domain.PickupRules.EffectiveDeadline(now.AddHours(2), pickupAppointment, pickupDeadline) == now.AddHours(2), "explicit pickup deadline preserved");
Check(StillGood.Api.V2.Domain.PickupRules.EffectiveDeadline(now.AddHours(8), pickupAppointment, pickupDeadline) == pickupDeadline, "pickup cannot extend beyond product cutoff");
var sellerProductService = new StillGood.Api.V2.Services.Implementations.ProductService(db, null!);
var scopedSellerProducts = (IQueryable<SanPham>)sellerProductService.GetType().GetMethod("SellerProducts", BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(sellerProductService, [123, (int?)456])!;
var sellerProductSql = scopedSellerProducts.OrderByDescending(x => x.MaSanPham).Skip(50).Take(50).ToQueryString();
Check(sellerProductSql.Contains("MaNguoiBan") && sellerProductSql.Contains("MaCuaHang") && sellerProductSql.Contains("456") && sellerProductSql.IndexOf("WHERE", StringComparison.Ordinal) < sellerProductSql.IndexOf("OFFSET", StringComparison.Ordinal), "seller store and ownership filtered before pagination");
Check(!sellerProductSql.Contains("HanSuDung") && !sellerProductSql.Contains("SoLuongTon"), "seller inventory includes products without sellable lots");

sealed class NoOpCarrierClient : StillGood.Api.V2.Integrations.Shipping.IShippingCarrierClient
{
    public Task Register(StillGood.Api.V2.DTOs.Shipping.CarrierShipmentRequest request, CancellationToken ct) => Task.CompletedTask;
    public Task<StillGood.Api.V2.Integrations.Shipping.CarrierCallResult> RegisterSigned(string carrierCode, StillGood.Api.V2.Integrations.Shipping.CarrierRegistration registration, CancellationToken ct) => Task.FromResult(new StillGood.Api.V2.Integrations.Shipping.CarrierCallResult(true));
    public Task<StillGood.Api.V2.Integrations.Shipping.CarrierCallResult> CancelSigned(string carrierCode, string maVanDon, CancellationToken ct) => Task.FromResult(new StillGood.Api.V2.Integrations.Shipping.CarrierCallResult(true));
}
