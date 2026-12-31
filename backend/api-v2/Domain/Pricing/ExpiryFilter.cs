namespace StillGood.Api.V2.Domain.Pricing;

public sealed record ExpiryFilter(int? MinDays = null, int? MaxDays = null, string? Level = null)
{
    public void Validate()
    {
        Guard.Require(MinDays is null or >= 0 and <= 3650 && MaxDays is null or >= 0 and <= 3650,
            "Số ngày còn hạn phải trong khoảng 0–3650.");
        Guard.Require(!MinDays.HasValue || !MaxDays.HasValue || MinDays <= MaxDays,
            "Số ngày tối thiểu không được vượt quá số ngày tối đa.");
        Guard.Require(Level == null || new[] { "NORMAL", "LIGHT", "MEDIUM", "URGENT", "SAME_DAY", "EXPIRED" }.Contains(Level),
            "Mức cận hạn không hợp lệ.");
    }

    public IQueryable<LoSanPham> Apply(IQueryable<LoSanPham> lots, DateTime now)
    {
        if (MinDays is int min) { var from = now.AddDays(min); lots = lots.Where(l => l.HanSuDung >= from); }
        if (MaxDays is int max) { var to = now.AddDays(max); lots = lots.Where(l => l.HanSuDung <= to); }
        var day1 = now.AddDays(1); var day3 = now.AddDays(3);
        var day7 = now.AddDays(7); var day14 = now.AddDays(14);
        return Level switch
        {
            "SAME_DAY" => lots.Where(l => l.HanSuDung > now && l.HanSuDung < day1),
            "URGENT" => lots.Where(l => l.HanSuDung >= day1 && l.HanSuDung <= day3),
            "MEDIUM" => lots.Where(l => l.HanSuDung > day3 && l.HanSuDung <= day7),
            "LIGHT" => lots.Where(l => l.HanSuDung > day7 && l.HanSuDung <= day14),
            "NORMAL" => lots.Where(l => l.HanSuDung > day14),
            "EXPIRED" => lots.Where(l => l.HanSuDung <= now),
            _ => lots,
        };
    }
}
