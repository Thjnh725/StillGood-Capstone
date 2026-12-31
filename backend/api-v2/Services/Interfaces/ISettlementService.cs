using StillGood.Api.V2.Domain.Promotions;
namespace StillGood.Api.V2.Services.Interfaces;

// Turns a finished order into numbers (who funded what, commission, gateway
// fee, what the seller is owed). It reads only the financial snapshot stored
// on the order, never the live voucher, so editing a promotion later cannot
// change what a past order settles to. It books nothing: WalletService does.
public interface ISettlementService
{
    SettlementResult ForOrder(DonHang order, string phuongThucThanhToan);
    decimal CommissionRate { get; }
    // Payment gateway fee rate (Finance:MomoGatewayFeeRate). 0 = StillGood charges no payment fee (current policy).
    decimal GatewayFeeRate { get; }
    // Who bears the payment gateway fee (Finance:PaymentFeePayer): SELLER or PLATFORM.
    string PaymentFeePayerName { get; }
}
