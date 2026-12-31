using StillGood.Api.V2.Domain.Promotions;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class SettlementService(IConfiguration config) : ISettlementService
{
    public decimal CommissionRate => config.GetValue<decimal?>("Finance:CommissionRate") ?? 0.05m;
    // Business policy today: StillGood charges no payment fee, so the rate defaults to 0 and a missing setting means
    // "no fee". The whole fee mechanism (rate, payer, ledger lines) stays in place: if a provider contract ever
    // introduces a fee, set Finance:MomoGatewayFeeRate (and Finance:PaymentFeePayer) and nothing else changes.
    public decimal GatewayFeeRate => config.GetValue<decimal?>("Finance:MomoGatewayFeeRate") ?? 0m;
    // Who bears the payment gateway fee is a business policy, separate from how the fee is computed.
    // Default SELLER keeps the behaviour the platform has always had.
    private PaymentFeePayer FeePayer => string.Equals(config["Finance:PaymentFeePayer"], "PLATFORM", StringComparison.OrdinalIgnoreCase)
        ? PaymentFeePayer.Platform : PaymentFeePayer.Seller;

    public string PaymentFeePayerName => FeePayer == PaymentFeePayer.Platform ? "PLATFORM" : "SELLER";

    public SettlementResult ForOrder(DonHang order, string phuongThucThanhToan)
    {
        // GiamGia is the authoritative total; if a row ever disagrees with its own split, the
        // unexplained part is attributed to the seller (the old "shop code" default) instead of
        // inventing platform money.
        var platform = Math.Clamp(order.GiamGiaSan, 0, order.GiamGia);
        var seller = order.GiamGia - platform;
        return SettlementCalculator.Compute(new SettlementInput(order.TienHang, seller, platform, order.PhiVanChuyen,
            phuongThucThanhToan == "MOMO", CommissionRate, GatewayFeeRate, FeePayer));
    }
}
