namespace StillGood.Api.V2.Domain.Promotions;

// How much of the shipping fee a FREESHIP voucher covers. Kept free of any database access so the rules can be
// tested on their own.
//
// A FREESHIP voucher reuses the voucher columns, read as "shipping fee covered":
//   SO_TIEN    -> covers up to GiaTri đồng of the fee              (e.g. 15.000đ off shipping)
//   PHAN_TRAM  -> covers GiaTri % of the fee, at most GiamToiDa    (e.g. free shipping up to 30.000đ = 100%, cap 30.000)
// It never covers more than the fee itself, so a 0đ fee gives 0đ and a fee below the cap is covered in full.
public static class ShippingVoucherCalculator
{
    public static decimal Covered(string loaiGiam, decimal giaTri, decimal? giamToiDa, decimal totalFee)
    {
        if (totalFee <= 0 || giaTri <= 0)
            return 0;
        var amount = loaiGiam == "PHAN_TRAM"
            ? decimal.Round(totalFee * Math.Min(giaTri, 100) / 100, 0, MidpointRounding.AwayFromZero)
            : giaTri;
        if (loaiGiam == "PHAN_TRAM" && giamToiDa.HasValue)
            amount = Math.Min(amount, giamToiDa.Value);
        return Math.Min(amount, totalFee);
    }

    // The cover is granted on the whole order's fee and shared over the delivered stores by their fee; the
    // allocator makes the parts add back to the cover to the đồng and never exceed a store's own fee.
    public static decimal[] SplitByStore(decimal covered, IReadOnlyList<decimal> storeFees) => PromotionAllocator.Allocate(covered, storeFees);
}
