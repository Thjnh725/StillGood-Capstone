namespace StillGood.Api.V2.Domain.Promotions;

public enum PaymentFeePayer { Seller, Platform }

public sealed record SettlementInput(
    decimal Gross,              // DonHang.TienHang — goods at list price before any voucher
    decimal SellerDiscount,     // DonHang.GiamGiaNguoiBan
    decimal PlatformDiscount,   // DonHang.GiamGiaSan
    decimal ShippingFee,        // DonHang.PhiVanChuyen (passes through the gateway, never seller revenue)
    bool ThroughGateway,        // true for MOMO; COD has no gateway fee
    decimal CommissionRate,
    decimal GatewayFeeRate,
    PaymentFeePayer FeePayer);

public sealed record SettlementResult(
    decimal Gross,
    decimal SellerDiscount,
    decimal PlatformDiscount,
    decimal TotalDiscount,
    decimal GoodsPaid,            // what the buyer actually paid for the goods: Gross - TotalDiscount
    decimal BuyerPaid,            // GoodsPaid + shipping
    decimal CommissionBase,
    decimal CommissionAmount,
    decimal PaymentFeeBase,
    decimal PaymentFeeAmount,
    PaymentFeePayer PaymentFeePayer,
    decimal PaymentFeeChargedToSeller,
    decimal SellerReceivable,     // what lands in the seller wallet (held balance)
    decimal PlatformSubsidy)      // what the platform pays out of its own pocket for platform vouchers
{
    public decimal BuyerMerchandisePaid => GoodsPaid;
    public decimal SellerPaidPaymentFee => PaymentFeeChargedToSeller;

    // Invariant 1 — who paid for the merchandise: what the buyer paid for the goods plus what the platform
    // topped up is exactly the price less the part the seller chose to give away.
    public bool MerchandiseFundingBalanced => BuyerMerchandisePaid + PlatformSubsidy == Gross - SellerDiscount;

    // Invariant 2 — where the seller's side goes: Gross - SellerDiscount is split with no remainder into what
    // the seller receives, the commission, and the gateway fee the seller bears. A gateway fee the platform
    // absorbs is the platform's own expense (booked in SoCaiSan) and is deliberately NOT part of this equation.
    public bool SellerSettlementBalanced => Gross - SellerDiscount == SellerReceivable + CommissionAmount + SellerPaidPaymentFee;

    // Invariant 3 — the fee is either the seller's or the platform's, never both and never neither.
    public bool FeeOwnershipConsistent => PaymentFeePayer == PaymentFeePayer.Seller
        ? SellerPaidPaymentFee == PaymentFeeAmount
        : SellerPaidPaymentFee == 0;

    public bool Reconciles => MerchandiseFundingBalanced && SellerSettlementBalanced && FeeOwnershipConsistent;

    // The platform's own result on this order: commission earned, minus the
    // subsidy it funded, minus gateway fees it chose to absorb.
    public decimal PlatformNet => CommissionAmount - PlatformSubsidy - (PaymentFeePayer == PaymentFeePayer.Platform ? PaymentFeeAmount : 0);
}

// The single place that knows how an order turns into money. WalletService
// only books what this returns, and tests exercise it without a database.
public static class SettlementCalculator
{
    public static SettlementResult Compute(SettlementInput i)
    {
        var total = i.SellerDiscount + i.PlatformDiscount;
        var goodsPaid = i.Gross - total;
        // A voucher the seller funds lowers the seller's real sales. One the
        // platform funds does not: the seller still earns the full price and
        // the platform tops up the difference.
        var commissionBase = i.Gross - i.SellerDiscount;
        var commission = Round(commissionBase * i.CommissionRate);
        // The gateway only charges on what actually passes through it. Shipping
        // is excluded (the seller never receives it and has never been charged
        // fee on it), as is anything paid in cash.
        var feeBase = i.ThroughGateway ? goodsPaid : 0m;
        var fee = Round(feeBase * i.GatewayFeeRate);
        var chargedToSeller = i.FeePayer == PaymentFeePayer.Seller ? fee : 0m;
        var receivable = commissionBase - commission - chargedToSeller;
        return new SettlementResult(i.Gross, i.SellerDiscount, i.PlatformDiscount, total, goodsPaid, goodsPaid + i.ShippingFee,
            commissionBase, commission, feeBase, fee, i.FeePayer, chargedToSeller, receivable, i.PlatformDiscount);
    }

    private static decimal Round(decimal v) => decimal.Round(v, 0, MidpointRounding.AwayFromZero);
}
