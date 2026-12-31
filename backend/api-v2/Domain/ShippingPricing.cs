namespace StillGood.Api.V2.Domain;

// Stillgood's internal estimated tariff, not a live GHN/GHTK carrier quote.
public static class ShippingPricing
{
    // TODO: production needs geocoding/routing instead of a fixed missing-coordinate fallback.
    public const decimal DefaultShippingDistanceKm = 5m;
    // TODO: require product weight for delivery-enabled products once legacy data is complete.
    public const int DefaultProductWeightGram = 500;

    public static decimal DistanceKm(decimal? lat1, decimal? lng1, decimal? lat2, decimal? lng2)
    {
        if (lat1 is null || lng1 is null || lat2 is null || lng2 is null) return DefaultShippingDistanceKm;
        const double earthRadiusKm = 6371.0;
        var dLat = ToRadians((double)(lat2.Value - lat1.Value));
        var dLng = ToRadians((double)(lng2.Value - lng1.Value));
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
            Math.Cos(ToRadians((double)lat1.Value)) * Math.Cos(ToRadians((double)lat2.Value)) *
            Math.Sin(dLng / 2) * Math.Sin(dLng / 2);
        var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
        return (decimal)Math.Round(earthRadiusKm * c, 2);
    }

    public static decimal Fee(string loaiDichVu, decimal distanceKm, int trongLuongGram)
    {
        if (loaiDichVu == "STORE_PICKUP") return 0m;
        var distanceFee = loaiDichVu switch
        {
            "STANDARD" => distanceKm switch
            {
                <= 5m => 15000m,
                <= 10m => 20000m,
                <= 15m => 25000m,
                _ => 30000m
            },
            "EXPRESS" => 20000m + decimal.Ceiling(Math.Max(0m, distanceKm - 3m)) * 4000m,
            _ => throw new ArgumentOutOfRangeException(nameof(loaiDichVu), loaiDichVu, "Unknown shipping method.")
        };
        var weightFee = decimal.Ceiling(Math.Max(0m, (decimal)trongLuongGram - 3000m) / 500m) * 2500m;
        return distanceFee + weightFee;
    }

    private static double ToRadians(double degrees) => degrees * Math.PI / 180;
}
