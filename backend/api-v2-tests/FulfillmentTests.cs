using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.DTOs.Orders;
using StillGood.Api.V2.DTOs.Shipping;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class FulfillmentTests
{
    static void Check(bool ok, string name) { if (!ok) throw new Exception(name); Console.WriteLine("PASS " + name); }
    public static void Rules()
    {
        var placed = new DateTime(2026, 11, 18, 1, 0, 0, DateTimeKind.Utc);
        var near = new LoSanPham { HanSuDung = placed.AddDays(7) };
        var far = new LoSanPham { HanSuDung = placed.AddDays(7).AddSeconds(1) };
        Check(PickupRules.CheckoutDeadline([near], placed) == placed.AddHours(24), "exactly seven days uses 24h");
        Check(PickupRules.CheckoutDeadline([far], placed) == placed.AddHours(48), "over seven days uses 48h");
        Check(PickupRules.CheckoutDeadline([far, near], placed) == placed.AddHours(24), "mixed lots use earliest 24h limit");
        Check(PickupRules.AllowsWindow([near], placed.AddHours(23), placed.AddHours(24), placed), "slot ending at 24h accepted");
        Check(!PickupRules.AllowsWindow([near], placed.AddHours(23), placed.AddHours(24).AddSeconds(1), placed), "slot crossing 24h rejected despite valid start");
        Check(PickupRules.AllowsWindow([far], placed.AddHours(47), placed.AddHours(48), placed), "slot ending at 48h accepted");
        Check(!PickupRules.AllowsWindow([far], placed.AddHours(47), placed.AddHours(48).AddSeconds(1), placed), "slot crossing 48h rejected");
        near.HanSuDung = placed.AddHours(3);
        Check(PickupRules.CheckoutDeadline([near], placed) == near.HanSuDung, "expiry shortens pickup window");
        Check(!PickupRules.AllowsWindow([near], placed.AddHours(2), near.HanSuDung, placed), "slot reaching expiry rejected");
        near.LaGiaiCuuTrongNgay = true; near.ThoiGianGiaiCuuKetThuc = placed.AddHours(1);
        Check(!PickupRules.AllowsWindow([near], placed.AddMinutes(30), placed.AddHours(2), placed), "rescue cutoff shortens pickup window");
        var before = new DateTime(2026, 11, 13, 10, 59, 59, DateTimeKind.Utc);
        var policy = new FulfillmentSafetyPolicy(TimeSpan.FromMinutes(10), TimeSpan.FromMinutes(10), TimeSpan.FromMinutes(30), true);
        var lot = new LoSanPham { MaLo = 1, HanSuDung = new DateTime(2026, 11, 13, 16, 59, 59, DateTimeKind.Utc) };
        Check(FulfillmentEligibility.Check(lot, "EXPRESS", before, before.AddHours(1), policy).Status == "CAUTION", "17:59:59 express considered with verified fixture policy");
        foreach (var seconds in new[] { 1, 2 })
            Check(FulfillmentEligibility.Check(lot, "EXPRESS", before.AddSeconds(seconds), before.AddHours(1), policy).Code == "EXPRESS_TODAY_CUTOFF", "express today cutoff at/after 18:00 " + seconds);
        Check(FulfillmentEligibility.Check(lot, "STANDARD", before.AddSeconds(2), before.AddHours(1), policy).Status == "CAUTION", "same-day standard can qualify independently of express cutoff");
        Check(FulfillmentEligibility.Check(lot, "STORE_PICKUP", before.AddSeconds(2), before.AddHours(1), policy).Status == "ELIGIBLE", "pickup independently qualifies before safety cutoff");
        foreach (var offset in new[] { 1, 10 }) {
            lot.HanSuDung = new DateTime(2026, 11, 13, 16, 59, 59, DateTimeKind.Utc).AddDays(offset);
            Check(FulfillmentEligibility.Check(lot, "EXPRESS", before.AddHours(1), before.AddHours(2), policy).Code == null, "no today cutoff for future expiry " + offset);
        }
        lot.LoaiHanSuDung = "DATE_ONLY"; lot.NgayHanSuDungTrenNhan = new DateOnly(2026, 11, 13); lot.MaChinhSachHanSuDung = "TEST_ONLY";
        lot.HanSuDung = new DateTime(2026, 11, 13, 17, 0, 0, DateTimeKind.Utc);
        Check(FulfillmentEligibility.Check(lot, "EXPRESS", before.AddSeconds(1), before.AddHours(1), policy).Code == "EXPRESS_TODAY_CUTOFF", "DATE_ONLY uses label day not exclusive next day");
        foreach (var kind in new string?[] { null, "DATE_TIME" }) {
            lot.LoaiHanSuDung = kind;
            Check(FulfillmentEligibility.Check(lot, "STANDARD", before, lot.HanSuDung.AddSeconds(-1), policy).Code == "INSUFFICIENT_USE_TIME", "before expiry is not enough for minimum use " + kind);
            Check(FulfillmentEligibility.Check(lot, "STANDARD", before, lot.HanSuDung, policy).Code == "ETA_REACHES_EXPIRY", "ETA equals exclusive cutoff " + kind);
            Check(FulfillmentEligibility.Check(lot, "STANDARD", before, lot.HanSuDung.AddSeconds(1), policy).Code == "ETA_REACHES_EXPIRY", "ETA beyond cutoff " + kind);
        }
        Check(FulfillmentEligibility.Check(lot, "STANDARD", before, null, policy).Status == "UNCONFIRMED", "missing ETA cannot qualify");
        Check(FulfillmentEligibility.Check(lot, "STANDARD", before, before.AddHours(1), null).Status == "CAUTION", "basic ETA check does not require a product safety policy");
        Check(FulfillmentEligibility.Check(lot, "STORE_PICKUP", before, before.AddHours(1), null).Status == "ELIGIBLE", "valid pickup needs no minimum-use policy");
        Check(FulfillmentEligibility.Check(lot, "STORE_PICKUP", before, lot.HanSuDung, null).Code == "ETA_REACHES_EXPIRY", "pickup slot ending at expiry remains blocked without policy");
        Check(FulfillmentEligibility.Check(new LoSanPham { HanSuDung = new DateTime(2026, 11, 13, 16, 59, 59, DateTimeKind.Utc) }, "EXPRESS", before.AddSeconds(1), before.AddHours(1), null).Code == "EXPRESS_TODAY_CUTOFF", "18:00 basic express rule works without policy");
        var basicLot = new LoSanPham { HanSuDung = before.AddDays(1) };
        Check(FulfillmentEligibility.Check(basicLot, "EXPRESS", before.AddHours(1), before.AddHours(3), null).Status == "CAUTION", "tomorrow expiry after 18:00 remains eligible without policy");
        foreach (var delta in new[] { -1, 0, 1 })
            Check(FulfillmentEligibility.Check(basicLot, "STANDARD", before, basicLot.HanSuDung.AddSeconds(delta), null).Status == (delta < 0 ? "CAUTION" : "INELIGIBLE"), "basic ETA boundary without policy " + delta);
        Check(FulfillmentEligibility.Check(lot, "STANDARD", before, before.AddHours(1), policy with { StorageSupported = false }).Code == "STORAGE_UNSUPPORTED", "unsupported storage blocked");
        lot.LaGiaiCuuTrongNgay = true; lot.ThoiGianGiaiCuuKetThuc = before.AddMinutes(30);
        Check(FulfillmentEligibility.Check(lot, "STANDARD", before, before.AddHours(1), policy).Code == "ETA_REACHES_EXPIRY", "rescue cutoff precedes expiry");
        lot.LaGiaiCuuTrongNgay = false;
        Check(FulfillmentEligibility.Check(lot, "STANDARD", lot.HanSuDung, lot.HanSuDung.AddHours(1), policy).Code == "LOT_EXPIRED", "expired stock blocked");
        var option = new FulfillmentOption(1, "STANDARD", "CAUTION", true, [], 15000, 15000, 1, before.AddHours(1), before.AddHours(2), "INTERNAL_TARIFF", "INTERNAL_ESTIMATE");
        var express = option with { Method = "EXPRESS", Fee = 20000, PayableFee = 20000, EtaTo = before.AddHours(1) };
        Check(FulfillmentEligibility.Recommend([option, express]) == 0, "cheapest eligible delivery recommended without forcing express");
        Check(FulfillmentEligibility.Recommend([option, express with { PayableFee = 5000 }]) == 1, "express cheaper after existing discount can be recommended");
        Check(FulfillmentEligibility.Recommend([option with { CanSelect = false }, express with { CanSelect = false }]) == null, "unknown or invalid choices are not recommended");
        Check(FulfillmentEligibility.Recommend([option, express with { PayableFee = 15000 }]) == 1, "equal net cost prefers earlier ETA");
        var r = new ShippingEvaluationRequest([new(1, 2)], [new(1, "DELIVERY", 1, "STANDARD")]);
        var issued = new DateTime(2026, 11, 13, 10, 0, 0, DateTimeKind.Utc);
        option = option with { EtaFrom = issued.AddMinutes(5), EtaTo = issued.AddHours(1).AddMinutes(5) };
        var ack = ShippingService.Confirmation(r, [option], issued);
        Check(ack == ShippingService.Confirmation(r, [option with { EtaFrom = option.EtaFrom!.Value.AddSeconds(2), EtaTo = option.EtaTo!.Value.AddSeconds(2) }], issued.AddSeconds(2)), "few-second ETA drift does not cause endless reconfirmation");
        Check(ack != ShippingService.Confirmation(r, [option with { Fee = 16000 }], issued), "fee change requires confirmation");
        Check(ack != ShippingService.Confirmation(r, [option with { EtaTo = option.EtaTo!.Value.AddHours(1) }], issued), "material ETA change requires confirmation");
        Check(ack == ShippingService.Confirmation(r, [option], issued.AddMinutes(2)), "time boundary alone does not invalidate unchanged delivery information");
        Check(ack == ShippingService.Confirmation(r, [option], issued.AddHours(1)), "idle checkout accepts unchanged information after a long wait");
        Check(ack != ShippingService.Confirmation(r with { Items = [new(1, 3)] }, [option], issued), "quantity change invalidates acknowledgement");
    }

    public static async Task Local(DbContextOptions<V2DbContext> options)
    {
        await using var db = new V2DbContext(options);
        var buyer = await db.NguoiMua.FirstAsync();
        var lot = await db.LoSanPham.FirstAsync(x => x.MaLo == 1);
        var product = await db.SanPham.SingleAsync(x => x.MaSanPham == lot.MaSanPham);
        product.TrongLuongGram = 100;
        lot.HanSuDung = DateTime.UtcNow.AddDays(10); lot.LaGiaiCuuTrongNgay = false; lot.TrangThai = "ACTIVE"; lot.SoLuongTon = 10;
        var store = await db.CuaHang.SingleAsync(x => x.MaCuaHang == product.MaCuaHang);
        store.DiaChi = "TP. Hồ Chí Minh"; store.ViDo = 10.7m; store.KinhDo = 106.6m;
        var address = new DiaChiNguoiMua { MaNguoiMua = buyer.MaNguoiMua, DiaChi = "TP. Hồ Chí Minh", ViDo = 10.71m, KinhDo = 106.61m, TenNguoiNhan = "TEST", SDT = "0900000000", TrangThai = "ACTIVE" };
        db.Add(address);
        var cart = await db.GioHang.SingleAsync(x => x.MaNguoiMua == buyer.MaNguoiMua);
        await db.ChiTietGioHang.Where(x => x.MaGioHang == cart.MaGioHang).ExecuteDeleteAsync();
        db.Add(new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = lot.MaLo, SoLuong = 1 });
        await db.SaveChangesAsync();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Fulfillment:Mode"] = "ENFORCE", ["Fulfillment:ProductIds:0"] = product.MaSanPham.ToString(), ["Shipping:Standard:Enabled"] = "true", ["Shipping:Express:Enabled"] = "true" }).Build();
        var fixtureCarrier = await db.DonViVanChuyen.FirstAsync();
        fixtureCarrier.TrangThai = "ACTIVE"; fixtureCarrier.KhuVucPhucVu = null; await db.SaveChangesAsync();
        var shipping = new ShippingService(db, config, null!, null!);
        var request = new ShippingEvaluationRequest([new(lot.MaLo, 1)], [new(store.MaCuaHang, "DELIVERY", address.MaDiaChi, "STANDARD")]);
        var evaluation = await shipping.Evaluate(new(buyer.MaNguoiMua, "Buyer"), request, default);
        Check(evaluation.Options.Count == 3 && evaluation.Options.Single(x => x.Method == "STANDARD").CanSelect, "basic long-life delivery works without product policy");
        var service = new OrderService(db, config, new AvailabilityService(db), shipping, null!, new PickupSlotService(db), null!, null!, null!, NullLogger<OrderService>.Instance);
        var stock = (lot.SoLuongTon, lot.SoLuongDaGiu);
        var orders = await db.DonHang.CountAsync(); var payments = await db.GiaoDichThanhToan.CountAsync();
        var usages = await db.SuDungKhuyenMai.CountAsync();
        var checkout = new CheckoutRequest(null, null, Stores: request.Stores, MaLoList: [lot.MaLo], XacNhanGiaoHang: null);
        for (var attempt = 0; attempt < 2; attempt++) {
            try { await service.Checkout(buyer.MaNguoiMua, checkout, default); throw new Exception("Unsafe checkout accepted"); }
            catch (StillGood.Api.V2.Exceptions.ApiException e) { Check(e.Code == "FULFILLMENT_RECONFIRM" && e.Details is ShippingEvaluationResponse, "checkout rejection returns updated evaluation"); }
        }
        db.ChangeTracker.Clear(); var after = await db.LoSanPham.SingleAsync(x => x.MaLo == lot.MaLo);
        Check((after.SoLuongTon, after.SoLuongDaGiu) == stock && await db.DonHang.CountAsync() == orders && await db.GiaoDichThanhToan.CountAsync() == payments && await db.SuDungKhuyenMai.CountAsync() == usages,
            "rejected and retried checkout writes no order, payment, inventory hold or voucher usage");
        var trusted = new ShippingService(db, config, null!, null!, new FulfillmentPolicyCatalog(new Dictionary<(int, string), FulfillmentSafetyPolicy> {
            [(product.MaSanPham, "STANDARD")] = new(TimeSpan.FromMinutes(10), TimeSpan.FromMinutes(10), TimeSpan.FromHours(1), true) }));
        var trustedService = new OrderService(db, config, new AvailabilityService(db), trusted, null!, new PickupSlotService(db), null!, null!, null!, NullLogger<OrderService>.Instance);
        try { await trustedService.Checkout(buyer.MaNguoiMua, checkout with { XacNhanGiaoHang = null }, default); throw new Exception("Missing acknowledgement accepted"); }
        catch (StillGood.Api.V2.Exceptions.ApiException e) { Check(e.Code == "FULFILLMENT_RECONFIRM" && e.Details is ShippingEvaluationResponse, "eligible checkout still requires current fee/ETA confirmation before writes"); }

        // Reuse a seeded, already-confirmed fixture group: never create an order.
        var priorGroup = await db.NhomDonHang.FirstAsync(x => db.DonHang.Any(o => o.MaNhomDonHang == x.MaNhomDonHang && o.TrangThaiDonHang == "COMPLETED"));
        var priorPayment = new GiaoDichThanhToan { MaNhomDonHang = priorGroup.MaNhomDonHang, PhuongThuc = "CASH", MaDonHangDoiTac = "B2-SEEDED-CONFIRMED", TrangThai = "PAID", SoTien = priorGroup.TongThanhToan, ThoiGianTao = DateTime.UtcNow };
        db.Add(priorPayment);
        var replay = checkout with { Items = [new(lot.MaLo, 1)], MaYeuCauThanhToan = "B2-confirmed-replay-fixture", XacNhanGiaoHang = null };
        var fingerprint = (string)typeof(OrderService).GetMethod("ComputeRequestFingerprint", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!
            .Invoke(null, [priorGroup.MaNguoiMua, replay, new List<(int MaLo, int SoLuong)> { (lot.MaLo, 1) }])!;
        priorPayment.PhuongThuc = "CASH"; priorPayment.MaYeuCau = replay.MaYeuCauThanhToan;
        priorPayment.RawResponse = System.Text.Json.JsonSerializer.Serialize(new { idempotencyFingerprint = fingerprint });
        await db.SaveChangesAsync();
        var replayResult = System.Text.Json.JsonSerializer.SerializeToElement(await service.Checkout(priorGroup.MaNguoiMua, replay, default));
        Check(replayResult.GetProperty("daXuLyTruoc").GetBoolean() && await db.DonHang.CountAsync() == orders,
            "confirmed idempotent replay returns original group without applying new cutoff or creating orders");

        var secondLot = await db.LoSanPham.FirstAsync(x => x.MaSanPham == product.MaSanPham && x.MaLo != lot.MaLo);
        secondLot.HanSuDung = DateTime.UtcNow.AddHours(1); secondLot.TrangThai = "ACTIVE"; secondLot.SoLuongTon = 1; secondLot.SoLuongDaGiu = 0;
        db.Add(new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = secondLot.MaLo, SoLuong = 1 });
        await db.SaveChangesAsync();
        var mixed = await shipping.Evaluate(new(buyer.MaNguoiMua, "Buyer"), request with { Items = [new(lot.MaLo, 1), new(secondLot.MaLo, 1)] }, default);
        Check(mixed.Options.Single(x => x.Method == "STANDARD").Reasons.Any(x => x.Code == "ETA_REACHES_EXPIRY" && x.MaLoList.Contains(secondLot.MaLo)), "all lots evaluated and failing lot identified");
        var foreignStore = new CuaHang { MaNguoiBan = store.MaNguoiBan, TenCuaHang = "B2 TEST SECOND STORE", DiaChi = store.DiaChi, MaSoThue = "B2-TEST-TAX-SECOND", TrangThaiHoatDong = "ACTIVE", TrangThaiXetDuyet = "APPROVED", ViDo = store.ViDo, KinhDo = store.KinhDo };
        db.Add(foreignStore); await db.SaveChangesAsync();
        var foreignProduct = new SanPham { MaCuaHang = foreignStore.MaCuaHang, MaDanhMuc = product.MaDanhMuc, TenSanPham = "B2 TEST SECOND PRODUCT", GiaGoc = 10000, DonViTinh = product.DonViTinh, TrongLuongGram = 100, TrangThai = "ACTIVE" };
        db.Add(foreignProduct); await db.SaveChangesAsync();
        var foreignLot = new LoSanPham { MaSanPham = foreignProduct.MaSanPham, MaLoCuaNguoiBan = "B2-FOREIGN-LOT", DonViTinh = product.DonViTinh, NgayNhap = DateTime.UtcNow.Date, HanSuDung = DateTime.UtcNow.AddDays(10), TrangThai = "ACTIVE", MucDoCanHan = "NORMAL", SoLuongNhap = 1, SoLuongTon = 1 };
        db.Add(foreignLot); await db.SaveChangesAsync();
        db.Add(new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = foreignLot.MaLo, SoLuong = 1 });
        await db.SaveChangesAsync();
        var multi = await shipping.Evaluate(new(buyer.MaNguoiMua, "Buyer"), request with {
            Items = [new(lot.MaLo, 1), new(foreignLot.MaLo, 1)],
            Stores = [request.Stores[0], new(foreignProduct.MaCuaHang, "DELIVERY", address.MaDiaChi, "STANDARD")] }, default);
        Check(multi.Options.Count == 6 && multi.Options.All(x => x.Reasons.SelectMany(y => y.MaLoList).All(id => x.MaCuaHang == store.MaCuaHang ? id == lot.MaLo : id == foreignLot.MaLo)),
            "multiple stores keep reasons and lot identities scoped to their own store");
    }
}
