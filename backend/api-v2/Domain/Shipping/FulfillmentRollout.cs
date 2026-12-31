using Microsoft.Extensions.Configuration;
namespace StillGood.Api.V2.Domain.Shipping;

// Immutable per request; changing configuration never upgrades an existing order.
public sealed record FulfillmentRollout(string Mode, HashSet<int> StoreIds, HashSet<int> ProductIds)
{
    public static FulfillmentRollout Read(IConfiguration configuration)
    {
        var section = configuration.GetSection("Fulfillment");
        var mode = section["Mode"] ?? "DISABLED";
        if (mode is not ("DISABLED" or "SHADOW" or "ENFORCE"))
            throw new InvalidOperationException("Fulfillment:Mode must be DISABLED, SHADOW or ENFORCE.");
        var stores = section.GetSection("StoreIds").Get<int[]>() ?? [];
        var products = section.GetSection("ProductIds").Get<int[]>() ?? [];
        if (stores.Any(x => x <= 0) || products.Any(x => x <= 0))
            throw new InvalidOperationException("Fulfillment scope IDs must be positive.");
        return new(mode, stores.ToHashSet(), products.ToHashSet());
    }

    // A mixed basket at a scoped shop is enforced if ANY selected product is scoped.
    // This prevents adding an unverified product to bypass enforcement.
    public bool Enforces(int storeId, IEnumerable<int> products) => Mode == "ENFORCE"
        && (StoreIds.Count == 0 || StoreIds.Contains(storeId)) && (ProductIds.Count == 0 || products.Any(ProductIds.Contains));
}
