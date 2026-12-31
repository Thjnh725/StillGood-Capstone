namespace StillGood.Api.V2.Domain.Shipping;

public readonly record struct EtaRange(DateTime From, DateTime To);

// The single place that decides the estimated delivery window of a DELIVERY order. Deterministic: depends only on the
// service tier, the store-to-buyer distance and the server clock. Distance bands add to both ends of the range.
// Baseline: "ETA sơ bộ tính từ thời điểm đặt hàng" - the server checkout time. The system records when a seller actually
// packed the goods (DonGiaoTanNoi.ThoiGianSanSang) but has no predicted preparation time, and V1 deliberately adds no
// seller preparation SLA and no manual seller ETA. Whether to ship when the window reaches HanSuDung is NOT decided here.
// Missing coordinates are already mapped to 5 km by ShippingPricing.DistanceKm (no band applies).
public static class ShippingEtaCalculator
{
    public const decimal NearKm = 5m;
    public const decimal MidKm = 10m;

    public static (int FromHours, int ToHours) BaseHours(string service) => service == "EXPRESS" ? (4, 8) : (24, 48);

    public static int ExtraHours(string service, decimal distanceKm)
    {
        var express = service == "EXPRESS";
        if (distanceKm > MidKm) return express ? 4 : 12;
        if (distanceKm > NearKm) return express ? 2 : 6;
        return 0;
    }

    public static EtaRange Estimate(string service, decimal distanceKm, DateTime nowUtc)
    {
        var (from, to) = BaseHours(service);
        var extra = ExtraHours(service, distanceKm);
        return new EtaRange(nowUtc.AddHours(from + extra), nowUtc.AddHours(to + extra));
    }
}
