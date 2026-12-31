namespace StillGood.Api.V2.Services.Interfaces;

public interface IOrderService
{
    Task<object> Checkout(int buyerId, CheckoutRequest r, CancellationToken ct);
    Task<object> GetCheckoutStatusByRequestId(int buyerId, string key, CancellationToken ct);
    Task<object> PaymentOptions(int buyerId, PaymentOptionsRequest r, CancellationToken ct);
    Task<object> VerifyPickup(int sellerId, PickupVerifyRequest r, CancellationToken ct);
    Task<DonHang> ChangeOrder(int id, int actorId, bool buyer, StatusRequest r, CancellationToken ct, bool trustedCompletion = false, string? trustedCompletionActor = null);
    // For the shipping workflow only: applies a logistics-driven order change inside the CALLER's transaction.
    Task<DonHang> ChangeOrderWithinTransaction(int id, StatusRequest r, string actorLabel, int actorId, CancellationToken ct);
    Task<DonHang> ConfirmPickup(int id, int sellerId, PickupConfirmRequest r, CancellationToken ct);
    Task<object> Get(RequestActor actor, int page = 1, CancellationToken ct = default);
    Task<object> Detail(RequestActor actor, int id, CancellationToken ct);
    Task HandleExpiredReservations(DateTime now, CancellationToken ct);
    // Cancels online checkouts that were never paid in time (stock, pickup slot and voucher slot go back).
    Task HandleStalePayments(DateTime now, CancellationToken ct);
    // Cancels the still-unpaid orders of one online checkout and releases what they held. The caller owns
    // the transaction and SaveChanges, and calls NotifyUnpaidCancelled once it has committed.
    Task<List<DonHang>> CancelUnpaidGroup(Guid groupId, string note, string paymentStatus, CancellationToken ct, string actorLabel = "SYSTEM", int? actorId = null);
    Task NotifyUnpaidCancelled(IReadOnlyList<DonHang> orders, string lyDo, CancellationToken ct);
    Task CompleteFromDelivery(int orderId, CancellationToken ct);
    Task<object> ReorderPreview(int buyerId, int orderId, CancellationToken ct);
    Task<object> Reorder(int buyerId, int orderId, CancellationToken ct);
}

