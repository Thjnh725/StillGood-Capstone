using StillGood.Api.V2.Domain.Promotions;

// Pure rules of a free-shipping (FREESHIP) voucher: how much of the fee it covers and how that is shared over stores.
public static class ShippingVoucherTests
{
    public static void Run(Action<bool, string> check)
    {
        void Eq(decimal actual, decimal expected, string name) => check(actual == expected, $"{name} (got {actual:N0}, want {expected:N0})");

        // "Free shipping, up to 30.000đ" = 100% capped at 30.000
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 100, 30_000, 0), 0, "freeship 100% cap 30k: a 0đ fee gives 0đ");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 100, 30_000, 20_000), 20_000, "freeship 100% cap 30k: fee below the cap is covered in full");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 100, 30_000, 30_000), 30_000, "freeship 100% cap 30k: fee equal to the cap is covered in full");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 100, 30_000, 45_000), 30_000, "freeship 100% cap 30k: fee above the cap is covered only up to the cap");
        // "Giảm 50% phí ship, tối đa 15.000"
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 50, 15_000, 20_000), 10_000, "freeship 50% cap 15k: half of 20.000");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 50, 15_000, 50_000), 15_000, "freeship 50% cap 15k: half of 50.000 is capped at 15.000");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 50, null, 50_000), 25_000, "freeship 50% with no cap: plain half");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 33, null, 10_000), 3_300, "freeship percent rounds to whole đồng");
        // "Giảm 15.000đ phí ship"
        Eq(ShippingVoucherCalculator.Covered("SO_TIEN", 15_000, null, 0), 0, "freeship 15k amount: 0đ fee gives 0đ");
        Eq(ShippingVoucherCalculator.Covered("SO_TIEN", 15_000, null, 10_000), 10_000, "freeship 15k amount: never more than the fee");
        Eq(ShippingVoucherCalculator.Covered("SO_TIEN", 15_000, null, 40_000), 15_000, "freeship 15k amount: fee above the amount covers the amount");
        Eq(ShippingVoucherCalculator.Covered("PHAN_TRAM", 150, null, 10_000), 10_000, "a percent above 100 is treated as 100");
        Eq(ShippingVoucherCalculator.Covered("SO_TIEN", 0, null, 10_000), 0, "a zero value covers nothing");

        // Shared over delivered stores by fee: parts add back to the cover to the đồng and never exceed a store's own fee.
        var fees = new decimal[] { 20_000, 30_000, 10_000 };
        var cover = ShippingVoucherCalculator.Covered("PHAN_TRAM", 100, 25_000, fees.Sum());
        var parts = ShippingVoucherCalculator.SplitByStore(cover, fees);
        Eq(parts.Sum(), cover, "split over three stores adds back to the cover exactly");
        check(parts.Zip(fees).All(p => p.First <= p.Second && p.First >= 0), "split never exceeds a store's own fee");
        var full = ShippingVoucherCalculator.SplitByStore(ShippingVoucherCalculator.Covered("PHAN_TRAM", 100, 100_000, fees.Sum()), fees);
        check(full.Zip(fees).All(p => p.First == p.Second), "a cover as large as the total fee covers every store in full");
        var odd = ShippingVoucherCalculator.SplitByStore(10_001, new decimal[] { 5_000, 5_001, 7 });
        Eq(odd.Sum(), 10_001, "odd amounts still add back exactly (largest-remainder)");
        check(ShippingVoucherCalculator.SplitByStore(0, fees).All(x => x == 0), "a zero cover gives every store 0");
        // What the buyer finally pays on one delivered store: fee - cover, never negative.
        var storeFee = 22_000m;
        var storeCover = ShippingVoucherCalculator.SplitByStore(ShippingVoucherCalculator.Covered("SO_TIEN", 15_000, null, storeFee), new[] { storeFee })[0];
        Eq(storeFee - storeCover, 7_000, "one store: 22.000 fee, 15.000 voucher -> buyer pays 7.000");
    }
}
