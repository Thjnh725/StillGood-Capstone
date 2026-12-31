namespace StillGood.Api.V2.Domain.Promotions;

public sealed record RefundReversalInput(
    int LineQuantity,
    int AlreadyRefundedQuantity,
    int RefundQuantity,
    decimal UnitPrice,                 // ChiTietDonHang.DonGia
    decimal LineSellerDiscount,        // ChiTietDonHang.GiamGiaNguoiBan (whole line)
    decimal LinePlatformDiscount,      // ChiTietDonHang.GiamGiaSan (whole line)
    decimal BuyerRefund,               // HoanTien.SoTienHoan — what the buyer gets back
    decimal LedgerCommissionBase,      // what the original settlement charged commission on
    decimal LedgerCommission,          // the commission it actually charged
    bool SellerDiscountWasSettled);    // the original settlement booked a seller-promotion line

public sealed record RefundReversalResult(
    decimal BuyerRefund,
    decimal GoodsGross,                // list price of the refunded units
    decimal SellerDiscountShare,       // seller-funded discount that was on those units
    decimal PlatformDiscountShare,     // platform-funded discount that was on those units
    decimal BuyerNetCapacity,          // the most the buyer could get back for those units
    decimal SellerRevenueReversal,     // revenue taken back from the seller
    decimal CommissionReversal,        // commission the seller gets back
    decimal PlatformSubsidyReversal,   // subsidy the platform recovers
    decimal SellerDebit)               // SellerRevenueReversal - CommissionReversal
{
    // Platform pays the buyer, recovers its subsidy and the revenue from the
    // seller, and gives back the commission it had earned on it.
    public decimal PlatformNetCash => SellerDebit - BuyerRefund;
}

// Reverses exactly what was booked, in proportion to what is being refunded:
// - the buyer gets BuyerRefund (never more than they paid for those units);
// - the seller loses the revenue those units earned, net of any discount the
//   seller funded (they never received that part), but INCLUDING the part the
//   platform topped up, which goes back to the platform;
// - commission comes back at the rate the original settlement really charged,
//   so a later change to the config never rewrites history;
// - the gateway fee is not reversed (gateways keep it on refunds).
public static class RefundReversalCalculator
{
    public static RefundReversalResult Compute(RefundReversalInput i)
    {
        var goodsGross = i.UnitPrice * i.RefundQuantity;
        var sellerShare = PromotionAllocator.ShareOfUnits(i.LineSellerDiscount, i.LineQuantity, i.AlreadyRefundedQuantity, i.RefundQuantity);
        var platformShare = PromotionAllocator.ShareOfUnits(i.LinePlatformDiscount, i.LineQuantity, i.AlreadyRefundedQuantity, i.RefundQuantity);
        var capacity = goodsGross - sellerShare - platformShare;
        // The platform's top-up comes back in the same proportion as the buyer's refund, so
        // refunding half the price recovers half the subsidy and a full refund recovers all of it.
        var platformReversal = capacity <= 0 ? 0m : decimal.Round(platformShare * Math.Min(i.BuyerRefund, capacity) / capacity, 0, MidpointRounding.AwayFromZero);
        var revenueReversal = i.BuyerRefund + platformReversal;
        var rate = i.LedgerCommissionBase > 0 ? i.LedgerCommission / i.LedgerCommissionBase : 0m;
        var commissionReversal = decimal.Round(revenueReversal * rate, 0, MidpointRounding.AwayFromZero);
        // An order settled before seller discounts were booked was credited at list price, so
        // there is no seller-funded discount to report for it.
        return new RefundReversalResult(i.BuyerRefund, goodsGross, i.SellerDiscountWasSettled ? sellerShare : 0m, platformShare, capacity,
            revenueReversal, commissionReversal, platformReversal, revenueReversal - commissionReversal);
    }
}
