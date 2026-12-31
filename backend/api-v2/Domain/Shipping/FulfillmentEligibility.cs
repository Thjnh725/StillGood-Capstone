namespace StillGood.Api.V2.Domain.Shipping;

// Optional verified extra constraints. The basic HSD/ETA rules do not require a catalog.
public sealed record FulfillmentSafetyPolicy(TimeSpan Preparation, TimeSpan DelayBuffer,
    TimeSpan MinimumUse, bool StorageSupported);
public sealed class FulfillmentPolicyCatalog(IReadOnlyDictionary<(int ProductId, string Method), FulfillmentSafetyPolicy> policies)
{
    public FulfillmentSafetyPolicy? For(int productId, string method) => policies.GetValueOrDefault((productId, method));
}
public sealed record FulfillmentCheck(string Status, string? Code, string? Message);
public static class FulfillmentEligibility
{
    public static FulfillmentCheck Check(LoSanPham lot, string method, DateTime nowUtc,
        DateTime? etaTo, FulfillmentSafetyPolicy? policy)
    {
        var cutoff = PickupRules.Deadline([lot]);
        if (cutoff <= nowUtc) return new("INELIGIBLE", "LOT_EXPIRED", "Lô hàng đã hết hạn sử dụng hoặc hạn giải cứu.");
        if (method == "EXPRESS" && ExpiryValue.BusinessDate(lot) == DateOnly.FromDateTime(nowUtc.AddHours(7))
            && nowUtc.AddHours(7).TimeOfDay >= TimeSpan.FromHours(18))
            return new("INELIGIBLE", "EXPRESS_TODAY_CUTOFF", "Hỏa tốc cho hàng hết hạn hôm nay chỉ được chọn trước 18:00 giờ Việt Nam.");
        if (etaTo == null) return new("UNCONFIRMED", "ETA_UNAVAILABLE", "Chưa xác định được khoảng thời gian nhận hàng.");
        if (etaTo.Value >= cutoff) return new("INELIGIBLE", "ETA_REACHES_EXPIRY", "Thời gian nhận muộn nhất dự kiến bằng hoặc vượt hạn sử dụng/hạn giải cứu.");
        // Optional verified constraints remain effective; absence is not a fabricated zero-hour policy.
        if (policy == null) return new(method == "STORE_PICKUP" ? "ELIGIBLE" : "CAUTION", null,
            "Chỉ đáp ứng kiểm tra HSD/ETA cơ bản; không xác nhận điều kiện bảo quản hay thời gian sử dụng sau nhận.");
        if (policy.Preparation < TimeSpan.Zero || policy.DelayBuffer < TimeSpan.Zero || policy.MinimumUse <= TimeSpan.Zero)
            return new("UNCONFIRMED", "SAFETY_POLICY_INVALID", "Chính sách thời gian sử dụng chưa đầy đủ.");
        if (!policy.StorageSupported) return new("INELIGIBLE", "STORAGE_UNSUPPORTED", "Chưa đáp ứng điều kiện bảo quản của sản phẩm.");
        if (method == "STORE_PICKUP" && nowUtc + policy.Preparation >= etaTo.Value)
            return new("INELIGIBLE", "PREPARATION_EXCEEDS_SLOT", "Không còn đủ thời gian chuẩn bị trước khi khung nhận hàng kết thúc.");
        if (etaTo.Value + (method == "STORE_PICKUP" ? TimeSpan.Zero : policy.Preparation) + policy.DelayBuffer + policy.MinimumUse > cutoff)
            return new("INELIGIBLE", "INSUFFICIENT_USE_TIME", "Không còn đủ thời gian sử dụng theo chính sách sản phẩm sau khi nhận hàng.");
        return new(method == "STORE_PICKUP" ? "ELIGIBLE" : "CAUTION", null,
            method == "STORE_PICKUP" ? null : "ETA là ước tính nội bộ, không phải cam kết của hãng vận chuyển.");
    }

    public static int? Recommend(IReadOnlyList<StillGood.Api.V2.DTOs.Shipping.FulfillmentOption> options)
        => options.Select((value, index) => (value, index)).Where(x => x.value.CanSelect
            && x.value.Status is "ELIGIBLE" or "CAUTION"
            && x.value.Method != "STORE_PICKUP" && x.value.PayableFee.HasValue && x.value.EtaTo.HasValue)
            .OrderBy(x => x.value.TotalPayableShipping ?? x.value.PayableFee).ThenBy(x => x.value.EtaTo).Select(x => (int?)x.index).FirstOrDefault();
}
