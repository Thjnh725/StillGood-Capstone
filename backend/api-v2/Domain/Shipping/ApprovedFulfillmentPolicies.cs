using Microsoft.Extensions.Configuration;
namespace StillGood.Api.V2.Domain.Shipping;

// System-owned configuration, never seller/buyer request data. No default approvals.
public static class ApprovedFulfillmentPolicies
{
    public static FulfillmentPolicyCatalog Read(IConfiguration configuration)
    {
        var policies = new Dictionary<(int, string), FulfillmentSafetyPolicy>();
        foreach (var entry in configuration.GetSection("Fulfillment:Policies").GetChildren())
        {
            if (entry.GetValue<bool?>("Approved") != true) continue;
            var id = entry.GetValue<int>("ProductId");
            var method = entry["Method"];
            var preparation = entry.GetValue<double?>("PreparationMinutes");
            var delay = entry.GetValue<double?>("DelayBufferMinutes");
            var use = entry.GetValue<double?>("MinimumUseMinutes");
            var storage = entry.GetValue<bool?>("StorageSupported");
            if (id <= 0 || method is not ("STANDARD" or "EXPRESS" or "STORE_PICKUP")
                || string.IsNullOrWhiteSpace(entry["Source"]) || string.IsNullOrWhiteSpace(entry["Version"])
                || string.IsNullOrWhiteSpace(entry["ApprovedBy"])
                || !DateTimeOffset.TryParse(entry["ApprovedAt"], out var approvedAt) || approvedAt > DateTimeOffset.UtcNow
                || entry["StorageClass"] is not ("AMBIENT" or "CHILLED" or "FROZEN" or "SAME_DAY" or "SPECIAL")
                || preparation is null or < 0 or > 525600 || delay is null or < 0 or > 525600
                || use is null or <= 0 or > 525600 || !double.IsFinite(preparation.Value)
                || !double.IsFinite(delay.Value) || !double.IsFinite(use.Value) || storage == null
                || string.IsNullOrWhiteSpace(entry["CarrierCapabilitySource"]))
                throw new InvalidOperationException("Approved fulfillment policy requires verified source, version, approver, date, storage/capability and explicit valid durations.");
            if (!policies.TryAdd((id, method), new(TimeSpan.FromMinutes(preparation.Value), TimeSpan.FromMinutes(delay.Value), TimeSpan.FromMinutes(use.Value), storage.Value)))
                throw new InvalidOperationException("Duplicate approved fulfillment policy for product/method.");
        }
        var catalog = new FulfillmentPolicyCatalog(policies);
        var rollout = FulfillmentRollout.Read(configuration);
        return catalog;
    }
}
