namespace StillGood.Api.V2.Domain.Promotions;

public static class FundingSource
{
    public const string Seller = "SELLER";
    public const string Platform = "PLATFORM";
    public const string Shared = "SHARED";

    // The funding source is decided by who created the voucher, never by the
    // client: a shop code is always seller funded, a platform code never is.
    public static (string Source, decimal SellerShare) ForScope(string phamVi) =>
        phamVi == "SAN" ? (Platform, 0m) : (Seller, 100m);

    // Splits a discount into (seller part, platform part). The seller part is
    // rounded to whole đồng and the platform part is the exact remainder, so
    // the two always add back to the discount.
    public static (decimal Seller, decimal Platform) Split(decimal discount, decimal sellerSharePercent)
    {
        var seller = decimal.Round(discount * Math.Clamp(sellerSharePercent, 0, 100) / 100, 0, MidpointRounding.AwayFromZero);
        seller = Math.Min(seller, discount);
        return (seller, discount - seller);
    }
}
