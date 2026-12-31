using System.Text.Json;
using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Domain.Promotions;
using StillGood.Api.V2.Services.Implementations;

public static class ShippingPricingTests
{
    public static void Run(Action<bool, string> check)
    {
        (string Method, decimal Km, int Grams, decimal Expected)[] cases = [
            ("STANDARD", 2m, 1000, 15000m), ("STANDARD", 5m, 1200, 15000m),
            ("STANDARD", 5.1m, 1000, 20000m), ("STANDARD", 10m, 2000, 20000m),
            ("STANDARD", 10.1m, 2000, 25000m), ("STANDARD", 15m, 2000, 25000m),
            ("STANDARD", 16m, 2000, 30000m), ("STANDARD", 5m, 3100, 17500m),
            ("STANDARD", 5m, 3600, 20000m), ("STANDARD", 5m, 3000, 15000m),
            ("STANDARD", 5m, 3001, 17500m), ("STANDARD", 5m, 3500, 17500m),
            ("STANDARD", 5m, 4000, 20000m), ("STANDARD", 5.001m, 1000, 20000m),
            ("STANDARD", 10.001m, 1000, 25000m), ("STANDARD", 15.001m, 1000, 30000m),
            ("EXPRESS", 2m, 1000, 20000m), ("EXPRESS", 3m, 1000, 20000m),
            ("EXPRESS", 4m, 1000, 24000m), ("EXPRESS", 5m, 1200, 28000m),
            ("EXPRESS", 5.2m, 1000, 32000m), ("EXPRESS", 5m, 3600, 33000m),
            ("EXPRESS", 3.001m, 1000, 24000m), ("EXPRESS", 5m, 3000, 28000m),
            ("EXPRESS", 5m, 3001, 30500m), ("EXPRESS", 5m, 3500, 30500m),
            ("EXPRESS", 5m, 4000, 33000m), ("STANDARD", 0m, 0, 15000m),
            ("STORE_PICKUP", 0m, 0, 0m), ("STORE_PICKUP", 5m, 3600, 0m),
            ("STORE_PICKUP", 1000m, int.MaxValue, 0m)
        ];
        foreach (var c in cases)
            check(ShippingPricing.Fee(c.Method, c.Km, c.Grams) == c.Expected, $"tariff: {c.Method}, {c.Km} km, {c.Grams} g = {c.Expected}");
        check(ShippingPricing.DistanceKm(null, null, 10m, 106m) == ShippingPricing.DefaultShippingDistanceKm,
            "tariff: missing coordinates use the named 5 km default");
        check(ShippingPricing.DistanceKm(10m, 106m, 10m, 106m) == 0m, "tariff: existing coordinate algorithm preserves zero distance");
        check(!typeof(StillGood.Api.V2.DTOs.Orders.CheckoutRequest).GetProperties().Any(p => p.Name.Contains("PhiVanChuyen") || p.Name.Contains("ShippingFee")),
            "tariff: checkout request cannot supply the final shipping fee");

        // Per-store weight includes quantity and legacy default, never the whole cart.
        var shopAWeight = ShippingPricing.DefaultProductWeightGram * 2;
        var shopBWeight = 1200 * 2;
        var feeA = ShippingPricing.Fee("STANDARD", 5m, shopAWeight);
        var feeB = ShippingPricing.Fee("STANDARD", 7m, shopBWeight);
        check(feeA == 15000m && feeB == 20000m && feeA + feeB == 35000m, "tariff: two stores total 35,000 with no cross-store weight surcharge");
        foreach (var gateway in new[] { false, true })
        {
            var settlement = SettlementCalculator.Compute(new(100000m, 10000m, 5000m, feeA + feeB, gateway, .05m, 0m, PaymentFeePayer.Seller));
            check(settlement.BuyerPaid == 120000m && settlement.Reconciles, $"tariff: {(gateway ? "MoMo" : "COD")} uses goods + shipping - discounts");
        }
        foreach (var standard in new[] { false, true }) foreach (var express in new[] { false, true })
        {
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
                ["Shipping:Standard:Enabled"] = standard.ToString(), ["Shipping:Express:Enabled"] = express.ToString()
            }).Build();
            var methods = JsonSerializer.SerializeToElement(new ShippingService(null!, config, null!, null!).Methods());
            check(methods.EnumerateArray().Single(x => x.GetProperty("Code").GetString() == "STANDARD").GetProperty("Enabled").GetBoolean() == standard
                && methods.EnumerateArray().Single(x => x.GetProperty("Code").GetString() == "EXPRESS").GetProperty("Enabled").GetBoolean() == express,
                $"tariff: independent method flags standard={standard}, express={express}");
        }
    }
}
