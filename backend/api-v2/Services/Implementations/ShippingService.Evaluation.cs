using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.DTOs.Vouchers;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ShippingService
{
    public async Task<ShippingEvaluationResponse> Evaluate(RequestActor actor, ShippingEvaluationRequest r, CancellationToken ct)
    {
        Require(actor.Role == "Buyer", "Chỉ người mua được đánh giá phương thức nhận hàng.", 403);
        Require(r.Items.Count is > 0 and <= 100 && r.Items.Select(x => x.MaLo).Distinct().Count() == r.Items.Count && r.Items.All(x => x.SoLuong > 0), "Danh sách lô/số lượng không hợp lệ.");
        Require(r.Stores.Count is > 0 and <= 100 && r.Stores.Select(x => x.MaCuaHang).Distinct().Count() == r.Stores.Count, "Danh sách cửa hàng không hợp lệ.");
        var rollout = FulfillmentRollout.Read(configuration);
        var legacyQuotes = new Dictionary<int, ShippingFeeResponse>();
        var now = DateTime.UtcNow;
        var ids = r.Items.Select(x => x.MaLo).ToList();
        var lots = await db.LoSanPham.AsNoTracking().Where(x => ids.Contains(x.MaLo)).ToListAsync(ct);
        Require(lots.Count == ids.Count, "Không tìm thấy lô hàng được chọn.", 404);
        var productIds = lots.Select(x => x.MaSanPham).Distinct().ToList();
        var products = await db.SanPham.AsNoTracking().Where(x => productIds.Contains(x.MaSanPham)).ToDictionaryAsync(x => x.MaSanPham, ct);
        var storeIds = products.Values.Select(x => x.MaCuaHang).Distinct().Order().ToArray();
        Require(storeIds.SequenceEqual(r.Stores.Select(x => x.MaCuaHang).Order()), "Cửa hàng không khớp các lô đã chọn.");
        // Confirm that the preview represents the buyer's real selected cart quantities.
        var cart = await db.GioHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaNguoiMua == actor.Id, ct);
        Require(cart != null, "Giỏ hàng trống.", 409);
        var cartItems = await db.ChiTietGioHang.AsNoTracking().Where(x => x.MaGioHang == cart!.MaGioHang && ids.Contains(x.MaLo)).ToListAsync(ct);
        Require(r.Items.All(x => cartItems.Any(c => c.MaLo == x.MaLo && c.SoLuong == x.SoLuong)), "Số lượng trong giỏ đã thay đổi. Vui lòng cập nhật giỏ hàng.", 409);
        var result = new List<FulfillmentOption>();
        var carriers = await db.DonViVanChuyen.AsNoTracking().Where(x => x.TrangThai == "ACTIVE").ToListAsync(ct);
        // Load shared read-only context once. Query count must not grow with
        // every lot or with the two delivery alternatives for each store.
        var stores = await db.CuaHang.AsNoTracking().Where(x => storeIds.Contains(x.MaCuaHang))
            .ToDictionaryAsync(x => x.MaCuaHang, ct);
        var sellableStores = (await AvailabilityService.SellableStoreIds(db)
            .Where(id => storeIds.Contains(id)).ToListAsync(ct)).ToHashSet();
        var addressIds = r.Stores.Where(x => x.MaDiaChi.HasValue).Select(x => x.MaDiaChi!.Value).Distinct().ToArray();
        var addresses = await db.DiaChiNguoiMua.AsNoTracking()
            .Where(x => addressIds.Contains(x.MaDiaChi) && x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE")
            .ToDictionaryAsync(x => x.MaDiaChi, ct);
        foreach (var choice in r.Stores.OrderBy(x => x.MaCuaHang))
        {
            var store = stores[choice.MaCuaHang];
            var storeLots = lots.Where(x => products[x.MaSanPham].MaCuaHang == choice.MaCuaHang).ToList();
            var enforced = rollout.Enforces(store.MaCuaHang, storeLots.Select(x => x.MaSanPham));
            var general = new List<FulfillmentReason>();
            foreach (var lot in storeLots)
            {
                if (!Pricing.Sellable(lot, now) || products[lot.MaSanPham].TrangThai != "ACTIVE"
                    || lot.SoLuongTon < r.Items.Single(x => x.MaLo == lot.MaLo).SoLuong)
                    general.Add(new("LOT_UNAVAILABLE", "Lô hàng đã hết hạn, ngừng bán hoặc không đủ số lượng tồn kho.", [lot.MaLo]));
                else if (!sellableStores.Contains(store.MaCuaHang))
                    general.Add(new("LOT_UNAVAILABLE", "Cửa hàng hiện không thể nhận đơn hàng.", [lot.MaLo]));
            }
            foreach (var method in new[] { "STANDARD", "EXPRESS", "STORE_PICKUP" })
            {
                var reasons = new List<FulfillmentReason>(general);
                bool blocked = general.Count > 0, unknown = false;
                DateTime? from = null, to = null;
                decimal? fee = null, distance = null, payable = null, totalShipping = null;
                void Reason(string code, string message, bool unconfirmed = false) {
                    reasons.Add(new(code, message, storeLots.Select(x => x.MaLo).ToList()));
                    if (unconfirmed) unknown = true; else blocked = true;
                }
                if (method == "STORE_PICKUP")
                {
                    fee = payable = 0;
                    var selected = choice.PickupSlot;
                    var slot = selected == null ? null : await db.KhungGioNhanHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaKhungGio == selected.MaKhungGio && x.MaCuaHang == store.MaCuaHang && x.TrangThai == "ACTIVE", ct);
                    if (selected == null || selected.MaCuaHang != store.MaCuaHang || slot == null) Reason("PICKUP_SLOT_REQUIRED", "Chọn ngày và khung giờ nhận tại cửa hàng để đánh giá.", true);
                    else if (selected.NgayNhan < PickupSlotService.TodayVn() || selected.NgayNhan > PickupSlotService.TodayVn().AddDays(1)
                        || (slot.NgayApDung is DateOnly fixedDay ? fixedDay != selected.NgayNhan : slot.Thu != PickupSlotService.WeekdayVn(selected.NgayNhan)))
                        Reason("PICKUP_DAY_INVALID", "Ngày nhận hoặc khung giờ không còn phù hợp.");
                    else {
                        from = PickupSlotService.SlotStartUtc(selected.NgayNhan, slot.GioBatDau);
                        to = PickupSlotService.SlotStartUtc(selected.NgayNhan, slot.GioKetThuc);
                        if (to <= now) Reason("PICKUP_SLOT_ENDED", "Khung giờ nhận hàng đã kết thúc.");
                        if (from < now) from = now;
                        if (!PickupRules.AllowsWindow(storeLots, from.Value, to.Value, now)) Reason("PICKUP_WINDOW_EXCEEDS_DEADLINE", "Khung nhận hàng vượt hạn nhận 24/48 giờ hoặc hạn sử dụng/hạn giải cứu của lô.");
                    }
                }
                else
                {
                    if (!configuration.GetValue<bool>(method == "EXPRESS" ? "Shipping:Express:Enabled" : "Shipping:Standard:Enabled")) Reason("SERVICE_DISABLED", "Dịch vụ chưa được hệ thống hỗ trợ.");
                    var address = choice.MaDiaChi.HasValue ? addresses.GetValueOrDefault(choice.MaDiaChi.Value) : null;
                    if (address == null) Reason("ADDRESS_REQUIRED", "Chọn địa chỉ nhận hàng của bạn.", true);
                    else {
                        if (carriers.Count == 0) Reason("CARRIER_UNAVAILABLE", "Chưa có đơn vị vận chuyển đang hoạt động.", true);
                        else if (!carriers.Any(c => CarrierServes(c, address.DiaChi))) Reason("ROUTE_UNSUPPORTED", "Không có đơn vị vận chuyển được cấu hình phục vụ địa chỉ này.");
                        if (method == "EXPRESS" && !ShippingArea.CanExpress(store.DiaChi, address.DiaChi)) Reason("EXPRESS_AREA_UNSUPPORTED", "Hỏa tốc chỉ hỗ trợ cùng tỉnh/thành phố với cửa hàng.");
                        if (store.ViDo == null || store.KinhDo == null || address.ViDo == null || address.KinhDo == null) Reason("COORDINATES_MISSING", "Thiếu tọa độ để xác định phí và ETA; không dùng khoảng cách mặc định.", true);
                        else {
                            distance = ShippingPricing.DistanceKm(store.ViDo, store.KinhDo, address.ViDo, address.KinhDo);
                            var estimate = ShippingEtaCalculator.Estimate(method, distance.Value, now);
                            from = estimate.From; to = estimate.To;
                            if (storeLots.Any(x => products[x.MaSanPham].TrongLuongGram is <= 0)) Reason("WEIGHT_INVALID", "Trọng lượng đã khai báo không hợp lệ.");
                            var assumedWeight = storeLots.Any(x => products[x.MaSanPham].TrongLuongGram == null);
                            if (assumedWeight) reasons.Add(new("ESTIMATED_WEIGHT", "Phí ước tính dùng trọng lượng mặc định hiện có cho sản phẩm chưa khai báo; không phải trọng lượng đã xác minh.", storeLots.Where(x => products[x.MaSanPham].TrongLuongGram == null).Select(x => x.MaLo).ToList()));
                            var grams = storeLots.Sum(x => (long)(products[x.MaSanPham].TrongLuongGram ?? ShippingPricing.DefaultProductWeightGram) * r.Items.Single(i => i.MaLo == x.MaLo).SoLuong);
                            if (grams > 30000) Reason("WEIGHT_UNSUPPORTED", "Tổng trọng lượng vượt phạm vi báo phí hiện tại.");
                            else if (grams > 0) fee = payable = ShippingPricing.Fee(method, distance.Value, (int)grams);
                        }
                    }
                }
                foreach (var lot in storeLots)
                {
                    var check = FulfillmentEligibility.Check(lot, method, now, to, safetyPolicies?.For(lot.MaSanPham, method));
                    if (check.Code != null) {
                        reasons.Add(new(check.Code, check.Message!, [lot.MaLo]));
                        if (check.Status == "INELIGIBLE") blocked = true; else unknown = true;
                    }
                }
                // Reuse existing voucher preview for each alternative. Never reserve a voucher here.
                if (method != "STORE_PICKUP" && fee.HasValue && !string.IsNullOrWhiteSpace(r.MaKhuyenMaiVanChuyen))
                {
                    var delivery = r.Stores.Where(x => x.MaCuaHang == store.MaCuaHang || x.LoaiNhanHang == "DELIVERY")
                        .Where(x => x.MaDiaChi.HasValue && (x.MaCuaHang == store.MaCuaHang || x.LoaiDichVu is "STANDARD" or "EXPRESS"))
                        .Select(x => new DeliveryChoice(x.MaCuaHang, x.MaDiaChi!.Value, x.MaCuaHang == store.MaCuaHang ? method : x.LoaiDichVu!)).ToList();
                    try {
                        var preview = (VoucherStackPreviewResponse)await new VoucherService(db, notifications).PreviewStack(actor,
                            new VoucherStackPreviewRequest(ids, r.Stores.Select(x => new StoreVoucherCode(x.MaCuaHang, x.MaKhuyenMai)).ToList(), r.MaKhuyenMaiSan, delivery, r.MaKhuyenMaiVanChuyen), ct);
                        if (preview.VanChuyen?.HopLe != true) Reason("SHIPPING_VOUCHER_INVALID", preview.VanChuyen?.LyDo ?? "Mã giảm phí chưa hợp lệ.", true);
                        else {
                            payable = Math.Max(0, fee.Value - (preview.GiamPhiVanChuyen?.GetValueOrDefault(store.MaCuaHang) ?? 0));
                            totalShipping = (preview.PhiVanChuyen?.Values.Sum() ?? 0) - (preview.GiamPhiVanChuyen?.Values.Sum() ?? 0);
                        }
                    } catch (ApiException e) { Reason("SHIPPING_VOUCHER_UNCONFIRMED", e.Message, true); }
                }
                var status = blocked ? "INELIGIBLE" : unknown ? "UNCONFIRMED" : method == "STORE_PICKUP" ? "ELIGIBLE" : "CAUTION";
                if (method != "STORE_PICKUP" && to.HasValue) reasons.Add(new("INTERNAL_ETA", "ETA là ước tính nội bộ, không phải cam kết giao hàng của hãng.", []));
                result.Add(new(store.MaCuaHang, method, status, !blocked && !unknown, reasons, fee, payable, distance,
                    from.HasValue ? DateTime.SpecifyKind(from.Value, DateTimeKind.Utc) : null,
                    to.HasValue ? DateTime.SpecifyKind(to.Value, DateTimeKind.Utc) : null,
                    method == "STORE_PICKUP" ? "NO_SHIPPING_FEE" : "INTERNAL_TARIFF", method == "STORE_PICKUP" ? "STORE_SLOT" : "INTERNAL_ESTIMATE", TotalPayableShipping: totalShipping, Enforced: enforced));
            }
            // Legacy quote is isolated from safety evaluation. Historical defaults are
            // used only by the existing fee calculation, never as evidence for CanSelect.
            if (!enforced && choice.LoaiNhanHang == "DELIVERY" && choice.MaDiaChi.HasValue && choice.LoaiDichVu is "STANDARD" or "EXPRESS")
            {
                var grams = storeLots.Sum(l => (long)(products[l.MaSanPham].TrongLuongGram ?? ShippingPricing.DefaultProductWeightGram) * r.Items.Single(i => i.MaLo == l.MaLo).SoLuong);
                if (grams is > 0 and <= 30000)
                {
                    try { legacyQuotes[store.MaCuaHang] = await CalculateFee(actor, new(store.MaCuaHang, choice.MaDiaChi.Value, (int)grams, choice.LoaiDichVu), ct); }
                    catch (ApiException) { /* Existing checkout validates the legacy choice independently. */ }
                }
            }
            var group = result.Where(x => x.MaCuaHang == store.MaCuaHang).ToList();
            if (FulfillmentEligibility.Recommend(group) is int recommended) {
                var option = group[recommended]; var index = result.IndexOf(option); result[index] = option with { Recommended = true };
            }
        }
        var validUntil = new DateTime((now.Ticks / TimeSpan.FromMinutes(2).Ticks + 1) * TimeSpan.FromMinutes(2).Ticks, DateTimeKind.Utc);
        return new(result, now, validUntil, Confirmation(r, result, now), rollout.Mode, legacyQuotes);
    }

    // This is an acknowledgement fingerprint, not authorization. Eligibility and
    // money are always recomputed by the server. No client ETA/fee is trusted.
    public static string Confirmation(ShippingEvaluationRequest request, List<FulfillmentOption> options, DateTime? evaluatedAt = null)
    {
        var selected = request.Stores.OrderBy(x => x.MaCuaHang).Select(s => {
            var code = s.LoaiNhanHang == "STORE_PICKUP" ? "STORE_PICKUP" : s.LoaiDichVu;
            var o = options.FirstOrDefault(x => x.MaCuaHang == s.MaCuaHang && x.Method == code);
            var store = new { s.MaCuaHang, s.LoaiNhanHang,
                MaDiaChi = s.LoaiNhanHang == "DELIVERY" ? s.MaDiaChi : null,
                LoaiDichVu = s.LoaiNhanHang == "DELIVERY" ? s.LoaiDichVu : null,
                PickupSlot = s.LoaiNhanHang == "STORE_PICKUP" ? s.PickupSlot : null,
                MaKhuyenMai = string.IsNullOrWhiteSpace(s.MaKhuyenMai) ? null : s.MaKhuyenMai };
            return new { Store = store, Status = o?.Status, CanSelect = o?.CanSelect, Enforced = o?.Enforced, Fee = o?.Fee, PayableFee = o?.PayableFee,
                From = o?.EtaFrom?.Ticks / TimeSpan.FromMinutes(15).Ticks, To = o?.EtaTo?.Ticks / TimeSpan.FromMinutes(15).Ticks,
                Reasons = o?.Reasons.OrderBy(x => x.Code).ThenBy(x => string.Join(",", x.MaLoList.Order()))
                    .Select(x => new { x.Code, MaLoList = x.MaLoList.Order() }) };
        });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new {
            // Time passing alone does not change the information the buyer
            // acknowledged. Eligibility, fees and ETA are recomputed at checkout.
            Items = request.Items.OrderBy(x => x.MaLo), selected, request.MaKhuyenMaiVanChuyen, request.MaKhuyenMaiSan }))));
    }
}
