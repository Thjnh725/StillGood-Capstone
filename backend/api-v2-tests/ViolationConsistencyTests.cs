using StillGood.Api.V2.Domain;

internal static class ViolationConsistencyTests
{
    public static void Run()
    {
        for (byte current = 0; current <= 4; current++)
        foreach (var count in new[] { 0, 2, 3, 5, 6, 10 })
        foreach (var thresholds in new[] { (3, 6), (2, 4) })
        {
            var action = ViolationRules.Decide(count, thresholds.Item1, thresholds.Item2, current);
            var proposed = ViolationRules.ProposedLevel(count, thresholds.Item1, thresholds.Item2, current, true);
            var expected = current >= 4 ? current : action == ViolationRules.Action.Lock ? Math.Max(3, (int)current)
                : action == ViolationRules.Action.Warn ? Math.Max(1, (int)current) : current;
            if (proposed != expected) throw new Exception("Proposal disagrees with automatic enforcement");
            if (ViolationRules.ProposedLevel(count, thresholds.Item1, thresholds.Item2, current, false) != current)
                throw new Exception("Inactive store must retain its sanction");
        }
        var now = DateTime.UtcNow;
        if (ViolationRules.CountFrom(now, 30, now.AddDays(-2)) != now.AddDays(-2))
            throw new Exception("Old complaints counted after lock");
        Console.WriteLine("PASS violation proposal/enforcement parity, custom thresholds, existing sanctions, inactive stores and lock cutoff");
    }
}
