namespace StillGood.Api.V2.Services.Interfaces;

// Ví StillGood của người mua. Hiện chỉ nhận tiền hoàn từ sàn và trả tiền đơn hàng; nạp, rút và liên kết ngân hàng
// là hướng phát triển sau. Debit/CreditRefund không tự commit: chúng chạy trong transaction của nơi gọi (checkout,
// xác nhận hoàn tiền) để số dư, sổ cái và đơn hàng/hoàn tiền thay đổi cùng nhau hoặc không gì cả.
public interface IBuyerWalletService
{
    Task<object> Get(RequestActor actor, int page, CancellationToken ct);

    // Số dư hiện tại (0 nếu chưa có ví), không tạo ví.
    Task<decimal> Balance(int buyerId, CancellationToken ct);

    // Trừ ví để trả cho một lần thanh toán. Ném 409 WALLET_INSUFFICIENT nếu không đủ; không bao giờ để số dư âm.
    Task<SoCaiViNguoiMua> Debit(int buyerId, decimal amount, Guid maNhomDonHang, int? maDonHang, string note, CancellationToken ct);

    // Cộng tiền hoàn khiếu nại vào ví của chủ giao dịch. Cộng lại cùng một khoản hoàn là no-op (trả về null).
    Task<SoCaiViNguoiMua?> CreditRefund(HoanTien refund, CancellationToken ct);
}
