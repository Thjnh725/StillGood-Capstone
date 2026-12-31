namespace StillGood.Api.V2.Domain.Pricing;

public static class ExpiryRules
{
    // Calendar label day is distinct from the rolling SAME_DAY (<24h) level.
    public static bool ExpiresToday(LoSanPham lot, DateTime now) => lot.HanSuDung > now
        && StillGood.Api.V2.Domain.ExpiryValue.BusinessDate(lot) == DateOnly.FromDateTime(now.AddHours(7));
    // Preserve the existing rolling-duration thresholds, including the exact 24h boundary.
    public static string Level(DateTime expiry, DateTime now)
    {
        var days = (expiry - now).TotalDays;
        return days <= 0 ? "EXPIRED" : days < 1 ? "SAME_DAY" : days <= 3 ? "URGENT"
            : days <= 7 ? "MEDIUM" : days <= 14 ? "LIGHT" : "NORMAL";
    }

    public static bool Apply(LoSanPham lot, DateTime now)
    {
        if (lot.TrangThai is "DISPOSED" or "RETURNED") return false;
        var level = Level(lot.HanSuDung, now);
        var changed = lot.MucDoCanHan != level || level == "EXPIRED" && lot.TrangThai != "EXPIRED";
        lot.MucDoCanHan = level;
        if (level == "EXPIRED") lot.TrangThai = "EXPIRED";
        if (changed) lot.UpdatedAt = now;
        return changed;
    }
}
