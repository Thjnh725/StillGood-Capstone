namespace StillGood.Api.V2.Domain.Promotions;

// Splits a discount across order lines. The one rule that matters is that the
// parts add up to the total *exactly* — a đồng lost or invented in rounding
// is money that appears in or vanishes from the books.
public static class PromotionAllocator
{
    // Largest-remainder method: every part gets floor(total * weight / sum),
    // then the leftover đồng go to the parts with the biggest fractional
    // remainder, ties broken by lowest index. Deterministic, never negative,
    // and never above a part's own weight when total <= sum(weights).
    public static decimal[] Allocate(decimal total, IReadOnlyList<decimal> weights)
    {
        var result = new decimal[weights.Count];
        var sum = weights.Sum();
        if (total <= 0 || sum <= 0 || weights.Count == 0)
            return result;
        total = Math.Min(total, sum);
        var remainders = new decimal[weights.Count];
        var assigned = 0m;
        for (var i = 0; i < weights.Count; i++)
        {
            var exact = total * weights[i] / sum;
            result[i] = decimal.Floor(exact);
            remainders[i] = exact - result[i];
            assigned += result[i];
        }
        var leftover = total - assigned;
        foreach (var i in Enumerable.Range(0, weights.Count).OrderByDescending(i => remainders[i]).ThenBy(i => i))
        {
            if (leftover <= 0)
                break;
            var step = Math.Min(1m, leftover);
            if (result[i] + step > weights[i])
                continue;
            result[i] += step;
            leftover -= step;
        }
        return result;
    }

    // Cumulative proportional share used by partial refunds: the share for
    // units (done, done+take] of a line, so refunding a line in several
    // pieces always sums to exactly the line's allocation.
    public static decimal ShareOfUnits(decimal lineTotal, int lineQuantity, int alreadyDone, int take)
    {
        if (lineQuantity <= 0 || take <= 0 || lineTotal == 0)
            return 0;
        decimal Cum(int k) => decimal.Round(lineTotal * Math.Clamp(k, 0, lineQuantity) / lineQuantity, 0, MidpointRounding.AwayFromZero);
        return Cum(alreadyDone + take) - Cum(alreadyDone);
    }
}
