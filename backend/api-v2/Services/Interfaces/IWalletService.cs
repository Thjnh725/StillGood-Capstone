namespace StillGood.Api.V2.Services.Interfaces;

// MVP of FINANCE_AND_DISPUTES_SPEC.md §2-3. Two deliberate simplifications
// vs the full spec, documented here rather than left unexplained:
// - Commission rate is one global config value (Finance:CommissionRate), not
//   the per-category CauHinhHoaHong table with effective-date ranges. Every
//   order books the rate that was in effect at COMPLETED time (the ledger
//   lines are the historical record), so changing the config later never
//   rewrites past numbers — the spec's actual requirement — it just skips
//   the extra table needed for *different* rates to coexist per category.
// - Settlement is "withdraw whenever available balance covers it", not a
//   batched weekly KyDoiSoat. A seller's available balance already reflects
//   exactly what they're free to withdraw at any moment; a weekly batch is a
//   payout-scheduling policy on top of that, not a precondition for the
//   money being correctly tracked.
public interface IWalletService
{
    // Called by OrderService inside its own transaction when an order
    // reaches COMPLETED — adds ledger lines and adjusts the cached balance
    // via the shared DbContext, but does not SaveChanges/commit itself.
    Task CreditCompleted(DonHang order, string phuongThucThanhToan, CancellationToken ct);

    // Called by RefundService inside its own transaction when a refund
    // reaches SUCCEEDED. Same non-committing contract as CreditCompleted.
    Task DebitRefund(HoanTien refund, CancellationToken ct);

    // Complaint processing fee, charged once per complaint (a no-op when one was already booked).
    // Called by DebitRefund for refunds and by ComplaintService when a replacement is resolved.
    // Non-committing, same contract as DebitRefund.
    Task ChargeComplaintFee(int maKhieuNai, int maCuaHang, long? maHoanTien, CancellationToken ct);

    // Called periodically by WalletReleaseWorker. Owns its own
    // SaveChanges/commit per batch.
    Task ReleaseEligible(DateTime now, CancellationToken ct);

    Task<object> Get(RequestActor actor, CancellationToken ct, int? storeId = null);
    Task<RutTien> RequestWithdraw(RequestActor actor, WithdrawRequest r, CancellationToken ct);
    Task<object> AdminWithdrawals(RequestActor actor, CancellationToken ct);
    Task<object> AdminWithdrawalsPage(RequestActor actor, string status, int page, int pageSize, CancellationToken ct);
    Task DecideWithdraw(RequestActor actor, int id, WithdrawDecisionRequest r, CancellationToken ct);
}
