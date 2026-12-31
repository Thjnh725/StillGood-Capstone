namespace StillGood.Api.V2.Domain.Promotions;

public static class VoucherExpiryScope
{
    public static readonly string[] Allowed = ["TODAY", "DAY1_3", "DAY4_7", "DAY8_14"];
    public static string? Normalize(IEnumerable<string>? groups)
    {
        var selected = (groups ?? []).Distinct().ToArray();
        Guard.Require(selected.All(Allowed.Contains), "Nhóm hạn sử dụng không hợp lệ.");
        return selected.Length == 0 ? null : string.Join(",", Allowed.Where(selected.Contains));
    }
    public static string[] Read(string? groups) => string.IsNullOrEmpty(groups) ? [] : groups.Split(',');
    public static bool Matches(string? groups, DateTime expiryUtc, DateTime nowUtc, DateOnly? businessDate = null)
    {
        if (string.IsNullOrEmpty(groups)) return true;
        if (expiryUtc <= nowUtc) return false;
        var days = ((businessDate?.ToDateTime(TimeOnly.MinValue) ?? expiryUtc.AddHours(7).Date) - nowUtc.AddHours(7).Date).Days;
        var group = days == 0 ? "TODAY" : days <= 3 ? "DAY1_3" : days <= 7 ? "DAY4_7" : days <= 14 ? "DAY8_14" : "NORMAL";
        return Read(groups).Contains(group);
    }
}
