using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.DTOs.Orders;
using StillGood.Api.V2.DTOs.Shipping;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Notifications;

internal static class FulfillmentRolloutTests
{
    static void Check(bool ok, string message) { if (!ok) throw new Exception(message); Console.WriteLine("PASS B3 " + message); }
    public static IConfigurationRoot Config(string? mode = null, int product = 1, int? store = null)
    {
        var values = new Dictionary<string, string?> { ["Shipping:Standard:Enabled"] = "true", ["Shipping:Express:Enabled"] = "true" };
        if (mode != null) values["Fulfillment:Mode"] = mode;
        values["Fulfillment:ProductIds:0"] = product.ToString();
        if (store.HasValue) values["Fulfillment:StoreIds:0"] = store.ToString();
        return new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    }
    public static void Rules()
    {
        var empty = new ConfigurationBuilder().Build();
        Check(FulfillmentRollout.Read(empty).Mode == "DISABLED", "missing configuration defaults DISABLED");
        Check(!FulfillmentRollout.Read(Config("SHADOW")).Enforces(1, [1]), "SHADOW never enforces");
        var config = Config("ENFORCE", 7, 5);
        var rollout = FulfillmentRollout.Read(config);
        Check(rollout.Enforces(5, [7]) && !rollout.Enforces(6, [7]) && !rollout.Enforces(5, [8]), "explicit product AND optional store scope");
        Check(rollout.Enforces(5, [7, 8]), "mixed shop cannot bypass enforcement");
        config["Fulfillment:Mode"] = "DISABLED";
        Check(!FulfillmentRollout.Read(config).Enforces(5, [7]) && rollout.Enforces(5, [7]), "mode transitions preserve request snapshot");
        foreach (var mode in new[] { "", "AUTO", "enforce" }) {
            try { FulfillmentRollout.Read(Config(mode)); throw new Exception("Invalid mode accepted"); }
            catch (InvalidOperationException) { Check(true, "reject ambiguous mode " + mode); }
        }
        Check(FulfillmentRollout.Read(Config("ENFORCE")).Enforces(1, [1]), "basic ENFORCE does not require safety policy");
        Check(ApprovedFulfillmentPolicies.Read(Config("ENFORCE")).For(1, "STANDARD") == null, "no fabricated policy when absent");
        var policyConfig = Config("SHADOW");
        policyConfig["Fulfillment:Policies:0:ProductId"] = "1";
        Check(ApprovedFulfillmentPolicies.Read(policyConfig).For(1, "STANDARD") == null, "unapproved policy never becomes valid");
        policyConfig["Fulfillment:Policies:0:Approved"] = "true";
        try { ApprovedFulfillmentPolicies.Read(policyConfig); throw new Exception("Unverified policy accepted"); }
        catch (InvalidOperationException) { Check(true, "approval flag alone is insufficient"); }
        foreach (var method in new[] { "STANDARD", "EXPRESS", "STORE_PICKUP" }.Select((name, i) => (name, i))) {
            var key = $"Fulfillment:Policies:{method.i}:";
            foreach (var pair in new Dictionary<string,string> { ["ProductId"]="1", ["Method"]=method.name,
                ["Approved"]="true", ["Source"]="TEST FIXTURE ONLY", ["Version"]="fixture-v1", ["ApprovedBy"]="test",
                ["ApprovedAt"]="2026-01-01T00:00:00Z", ["StorageClass"]="AMBIENT", ["StorageSupported"]="true",
                ["CarrierCapabilitySource"]="TEST ONLY", ["PreparationMinutes"]="10", ["DelayBufferMinutes"]="10", ["MinimumUseMinutes"]="60" }) policyConfig[key + pair.Key] = pair.Value;
        }
        policyConfig["Fulfillment:Mode"] = "ENFORCE";
        Check(ApprovedFulfillmentPolicies.Read(policyConfig).For(1, "STANDARD")?.MinimumUse == TimeSpan.FromHours(1), "verified fixture supports explicit scoped enforcement");
        policyConfig["Fulfillment:Policies:0:MinimumUseMinutes"] = "0";
        try { ApprovedFulfillmentPolicies.Read(policyConfig); throw new Exception("Zero use accepted"); }
        catch (InvalidOperationException) { Check(true, "no implicit zero minimum-use policy"); }
    }

    public static async Task Local(DbContextOptions<V2DbContext> options)
    {
        await using var db = new V2DbContext(options);
        var buyer = await db.NguoiMua.FirstAsync();
        var lot = await db.LoSanPham.SingleAsync(x => x.MaLo == 1);
        lot.HanSuDung = DateTime.UtcNow.AddDays(10); lot.SoLuongTon = 10; lot.SoLuongDaGiu = 0; lot.TrangThai = "ACTIVE"; lot.LaGiaiCuuTrongNgay = false;
        var product = await db.SanPham.SingleAsync(x => x.MaSanPham == lot.MaSanPham);
        product.TrangThai = "ACTIVE";
        var cart = await db.GioHang.SingleAsync(x => x.MaNguoiMua == buyer.MaNguoiMua);
        var address = await db.DiaChiNguoiMua.FirstAsync(x => x.MaNguoiMua == buyer.MaNguoiMua && x.TrangThai == "ACTIVE");
        var notifications = new NotificationService(db, new NotificationQueue());
        var vouchers = new VoucherService(db, notifications);
        async Task AddCart() {
            await db.ChiTietGioHang.Where(x => x.MaGioHang == cart.MaGioHang && x.MaLo == lot.MaLo).ExecuteDeleteAsync();
            db.Add(new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = lot.MaLo, SoLuong = 1 });
            await db.SaveChangesAsync();
        }
        OrderService Service(IConfiguration config, ShippingService shipping) => new(db, config, new AvailabilityService(db), shipping,
            notifications, new PickupSlotService(db), null!, null!, vouchers, NullLogger<OrderService>.Instance);
        var request = new ShippingEvaluationRequest([new(lot.MaLo, 1)], [new(product.MaCuaHang, "DELIVERY", address.MaDiaChi, "STANDARD")]);
        await AddCart();
        var diagnostic = new ShippingService(db, Config("ENFORCE", product.MaSanPham), null!, notifications);
        var savedWeight = product.TrongLuongGram;
        product.TrongLuongGram = null; await db.SaveChangesAsync();
        var estimate = await diagnostic.Evaluate(new(buyer.MaNguoiMua, "Buyer"), request, default);
        Check(estimate.Options.Single(x => x.Method == "STANDARD") is { CanSelect: true, Fee: not null } estimated
            && estimated.Reasons.Any(x => x.Code == "ESTIMATED_WEIGHT"), "missing weight reuses existing tariff with explicit estimate warning");
        var savedLatitude = address.ViDo;
        address.ViDo = null; await db.SaveChangesAsync();
        var missingLocation = await diagnostic.Evaluate(new(buyer.MaNguoiMua, "Buyer"), request, default);
        Check(missingLocation.Options.Single(x => x.Method == "STANDARD") is { CanSelect: false, Status: "UNCONFIRMED", EtaTo: null }, "missing coordinates never invent sufficient ETA");
        product.TrongLuongGram = savedWeight; address.ViDo = savedLatitude; await db.SaveChangesAsync();
        foreach (var mode in new[] { "DISABLED", "SHADOW", "ENFORCE" })
        {
            await AddCart();
            var config = Config(mode, mode == "ENFORCE" ? product.MaSanPham + 999999 : product.MaSanPham);
            var shipping = new ShippingService(db, config, null!, notifications);
            var evaluation = await shipping.Evaluate(new(buyer.MaNguoiMua, "Buyer"), request, default);
            Check(evaluation.Options.Where(x => x.Method == "STANDARD").All(x => x.CanSelect && !x.Enforced), mode + " basic ETA rules do not require policy");
            var checkout = new CheckoutRequest(null, null, Stores: request.Stores, Items: request.Items, MaLoList: [lot.MaLo], MaYeuCauThanhToan: "B3-" + Guid.NewGuid().ToString("N"));
            var before = await db.DonHang.CountAsync();
            var service = Service(config, shipping);
            await service.Checkout(buyer.MaNguoiMua, checkout, default);
            Check(await db.DonHang.CountAsync() == before + 1, mode + " legacy/out-of-scope checkout succeeds on disposable DB");
            config["Fulfillment:Mode"] = "ENFORCE"; config["Fulfillment:ProductIds:0"] = product.MaSanPham.ToString();
            var replay = System.Text.Json.JsonSerializer.SerializeToElement(await service.Checkout(buyer.MaNguoiMua, checkout, default));
            Check(replay.GetProperty("daXuLyTruoc").GetBoolean() && await db.DonHang.CountAsync() == before + 1, "mode switch preserves idempotent confirmed replay");
        }
        await AddCart();
        var enforce = Config("ENFORCE", product.MaSanPham);
        var emptyShipping = new ShippingService(db, enforce, null!, notifications);
        var blocked = new CheckoutRequest(null, null, Stores: request.Stores, Items: request.Items, MaLoList: [lot.MaLo]);
        var count = await db.DonHang.CountAsync();
        try { await Service(enforce, emptyShipping).Checkout(buyer.MaNguoiMua, blocked, default); throw new Exception("Missing policy allowed"); }
        catch (ApiException e) { Check(e.Code == "FULFILLMENT_RECONFIRM", "basic eligible choice still requires confirmation"); }
        Check(await db.DonHang.CountAsync() == count, "unknown scope creates no order");
        var trusted = new ShippingService(db, enforce, null!, notifications, new FulfillmentPolicyCatalog(new Dictionary<(int,string),FulfillmentSafetyPolicy> {
            [(product.MaSanPham,"STANDARD")] = new(TimeSpan.FromMinutes(10),TimeSpan.FromMinutes(10),TimeSpan.FromHours(1),true) }));
        var evaluated = await trusted.Evaluate(new(buyer.MaNguoiMua,"Buyer"), request, default);
        try { await Service(enforce, trusted).Checkout(buyer.MaNguoiMua, blocked, default); throw new Exception("Missing ack allowed"); }
        catch (ApiException e) { Check(e.Code == "FULFILLMENT_RECONFIRM", "scoped valid choice requires acknowledgement"); }
        var basicEvaluation = await emptyShipping.Evaluate(new(buyer.MaNguoiMua,"Buyer"), request, default);
        await Service(enforce, emptyShipping).Checkout(buyer.MaNguoiMua, blocked with { XacNhanGiaoHang = basicEvaluation.Confirmation }, default);
        Check(await db.DonHang.CountAsync() == count + 1, "basic acknowledged checkout succeeds without product policy");
        // Existing PENDING_PAYMENT continues through a signed simulated callback after mode changes.
        await AddCart();
        var paymentConfig = Config("DISABLED", product.MaSanPham);
        foreach (var pair in new Dictionary<string,string> { ["Enabled"]="true", ["PartnerCode"]="B3TEST", ["AccessKey"]="fixture-access",
            ["SecretKey"]="fixture-secret", ["Endpoint"]="https://test-payment.momo.vn/v2/gateway/api/create",
            ["RedirectUrl"]="https://invalid.local/return", ["IpnUrl"]="https://invalid.local/ipn" }) paymentConfig["MoMoV2:"+pair.Key] = pair.Value;
        var paymentShipping = new ShippingService(db, paymentConfig, null!, notifications);
        var paymentService = Service(paymentConfig, paymentShipping);
        var pendingRequest = blocked with { PhuongThucThanhToan = "MOMO", MaYeuCauThanhToan = "SIMULATED-" + Guid.NewGuid().ToString("N") };
        var pendingResult = System.Text.Json.JsonSerializer.SerializeToElement(await paymentService.Checkout(buyer.MaNguoiMua, pendingRequest, default));
        var groupId = pendingResult.GetProperty("MaNhomDonHang").GetGuid();
        var payment = await db.GiaoDichThanhToan.SingleAsync(x => x.MaNhomDonHang == groupId);
        Check(await db.DonHang.AnyAsync(x => x.MaNhomDonHang == groupId && x.TrangThaiDonHang == "PENDING_PAYMENT"), "simulated pending payment created without gateway call");
        paymentConfig["Fulfillment:Mode"] = "ENFORCE";
        var stockBeforeCallback = await db.LoSanPham.Where(x => x.MaLo == lot.MaLo).Select(x => new { x.SoLuongTon, x.SoLuongDaGiu }).SingleAsync();
        var callback = new StillGood.Api.V2.DTOs.Payments.MomoIpn("B3TEST", payment.MaDonHangDoiTac, payment.MaYeuCau!, (long)payment.SoTien,
            "Fixture", "momo_wallet", 876543210, 0, "Successful", "qr", DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), "", "");
        callback = callback with { Signature = StillGood.Api.V2.Integrations.MoMo.MomoSignatures.Hash("fixture-secret",
            StillGood.Api.V2.Integrations.MoMo.MomoSignatures.NotificationRaw("fixture-access", callback)) };
        var momo = new MoMoPaymentService(null!, db, paymentConfig, notifications, vouchers, paymentService, NullLogger<MoMoPaymentService>.Instance);
        await momo.Notify(callback, default); await momo.Notify(callback, default);
        Check(await db.DonHang.AnyAsync(x => x.MaNhomDonHang == groupId && x.TrangThaiDonHang == "PENDING_CONFIRMATION" && x.TrangThaiThanhToan == "PAID"), "simulated callback remains valid after ENFORCE switch");
        var stockAfterCallback = await db.LoSanPham.Where(x => x.MaLo == lot.MaLo).Select(x => new { x.SoLuongTon, x.SoLuongDaGiu }).SingleAsync();
        Check(stockBeforeCallback.Equals(stockAfterCallback), "duplicate callback preserves stock reservations");
        count++;
        await AddCart();
        lot.HanSuDung = DateTime.UtcNow.AddSeconds(-1); await db.SaveChangesAsync();
        foreach (var mode in new[] { "DISABLED", "SHADOW" }) {
            var cfg = Config(mode);
            try { await Service(cfg, new ShippingService(db,cfg,null!,notifications)).Checkout(buyer.MaNguoiMua,blocked,default); throw new Exception("Expired lot allowed"); }
            catch (ApiException) { Check(await db.DonHang.CountAsync() == count + 1, mode + " preserves pre-B2 expired-lot rejection"); }
        }
    }
}
