namespace StillGood.Api.V2.Domain.Promotions;

public sealed record VoucherCostUsage(long UsageId, int VoucherId, int OrderId, decimal PlatformDiscount);

public static class VoucherCostCalculator
{
    // Split only actual posted recoveries. Include every voucher on each order,
    // even if the caller is displaying just one program, so shares stay stable.
    public static Dictionary<int, decimal> Recovered(
        IEnumerable<VoucherCostUsage> usages, IReadOnlyDictionary<int, decimal> recoveredByOrder)
    {
        var result = new Dictionary<int, decimal>();
        foreach (var order in usages.GroupBy(x => x.OrderId))
        {
            var rows = order.OrderBy(x => x.UsageId).ToArray();
            var shares = PromotionAllocator.Allocate(recoveredByOrder.GetValueOrDefault(order.Key),
                rows.Select(x => Math.Max(0, x.PlatformDiscount)).ToArray());
            for (var i = 0; i < rows.Length; i++)
                result[rows[i].VoucherId] = result.GetValueOrDefault(rows[i].VoucherId) + shares[i];
        }
        return result;
    }
}
