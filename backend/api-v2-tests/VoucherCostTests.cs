using StillGood.Api.V2.Domain.Promotions;

internal static class VoucherCostTests
{
    public static void Run()
    {
        static void Equal(decimal actual, decimal expected)
        {
            if (actual != expected) throw new Exception($"Expected {expected}, got {actual}");
        }
        var usages = new[] {
            new VoucherCostUsage(1, 10, 100, 3000),
            new VoucherCostUsage(2, 20, 100, 1000),
            new VoucherCostUsage(3, 10, 200, 2000),
            new VoucherCostUsage(4, 30, 100, 0),
        };
        var partial = VoucherCostCalculator.Recovered(usages, new Dictionary<int, decimal> { [100] = 2000 });
        Equal(partial[10], 1500); Equal(partial[20], 500); Equal(partial[30], 0);
        var full = VoucherCostCalculator.Recovered(usages, new Dictionary<int, decimal> { [100] = 4000, [200] = 2000 });
        Equal(full[10], 5000); Equal(full[20], 1000);
        var capped = VoucherCostCalculator.Recovered(usages, new Dictionary<int, decimal> { [100] = 9000 });
        Equal(capped.Values.Sum(), 4000);
        var none = VoucherCostCalculator.Recovered(usages, new Dictionary<int, decimal>());
        Equal(none.Values.Sum(), 0);
        var rounded = VoucherCostCalculator.Recovered(new[] {
            new VoucherCostUsage(1, 10, 100, 1), new VoucherCostUsage(2, 20, 100, 1),
        }, new Dictionary<int, decimal> { [100] = 1 });
        Equal(rounded[10], 1); Equal(rounded[20], 0); Equal(rounded.Values.Sum(), 1);
        Console.WriteLine("PASS voucher costs: partial/full recovery, stacked codes, multiple orders, caps, zero and exact rounding");
    }
}
