namespace StillGood.Api.V2.Domain;

public static class PickupRules
{
    public static DateTime Deadline(IEnumerable<LoSanPham> lots) => lots.Min(lot =>
        lot.LaGiaiCuuTrongNgay && lot.ThoiGianGiaiCuuKetThuc.HasValue
            && lot.ThoiGianGiaiCuuKetThuc.Value < lot.HanSuDung
                ? lot.ThoiGianGiaiCuuKetThuc.Value : lot.HanSuDung);

    // Near-expiry stock needs to move fast: cap the pickup window to 24h when
    // any lot in the order expires within 7 days of checkout, 48h otherwise —
    // but never later than the lot's own safety cutoff from Deadline().
    public static DateTime CheckoutDeadline(IEnumerable<LoSanPham> lots, DateTime now)
    {
        var lotList = lots as IList<LoSanPham> ?? lots.ToList();
        var nearExpiry = lotList.Min(lot => lot.HanSuDung) - now <= TimeSpan.FromDays(7);
        var window = now.AddHours(nearExpiry ? 24 : 48);
        var lotDeadline = Deadline(lotList);
        return lotDeadline < window ? lotDeadline : window;
    }

    public static bool AllowsWindow(IEnumerable<LoSanPham> lots, DateTime start, DateTime end, DateTime now)
    {
        var lotList = lots.ToList();
        var deadline = CheckoutDeadline(lotList, now);
        return start >= now && end > start && start < deadline && end <= deadline
            && end < Deadline(lotList);
    }

    // Older checkout versions stored the appointment itself as the deadline.
    // Preserve separately configured deadlines, and always respect current lot limits.
    public static DateTime EffectiveDeadline(DateTime stored, DateTime appointment, DateTime lotDeadline)
        => stored == appointment ? lotDeadline : (stored < lotDeadline ? stored : lotDeadline);
}
