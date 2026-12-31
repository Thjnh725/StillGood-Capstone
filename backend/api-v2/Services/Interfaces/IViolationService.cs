namespace StillGood.Api.V2.Services.Interfaces;

// Proposals and automatic enforcement share ViolationRules and the same configurable
// complaint-count window. Counts restart after the last lock. Permanent locks
// and other manual sanctions remain administrator decisions.
public interface IViolationService
{
    // Called by RefundService inside its own transaction when a refund
    // reaches SUCCEEDED. Non-committing, same contract as
    // IWalletService.DebitRefund. No-ops for LoaiKhieuNai "DELIVERY" (not
    // the store's fault) and for a complaint already recorded once.
    Task RecordFromRefund(HoanTien refund, CancellationToken ct);

    // Called by ComplaintService when a REPLACE complaint is resolved (same points as a refund,
    // recorded once per complaint). Non-committing like RecordFromRefund.
    Task RecordFromComplaint(int maKhieuNai, CancellationToken ct);

    // Called periodically by StoreAutoUnlockWorker: warns or temporarily locks stores by how many complaints against
    // them were accepted recently (Violations:WarningCount / LockCount / LockDays / WindowDays; defaults 3 / 6 / 7 / 30).
    // After a lock the count restarts from the lock time. Permanent lock stays an admin decision.
    Task AutoEvaluate(DateTime now, CancellationToken ct);

    // Admin: every approved store's current violation state plus the
    // live-computed proposal using the same counts as automatic enforcement.
    Task<object> Get(RequestActor actor, CancellationToken ct);

    // Admin: apply a manual sanction level independently of automatic enforcement.
    Task Apply(RequestActor actor, int maCuaHang, ViolationApplyRequest r, CancellationToken ct);

    // Admin: lift a lock early.
    Task Unlock(RequestActor actor, int maCuaHang, CancellationToken ct);

    // Called periodically by StoreAutoUnlockWorker: reactivates any store
    // whose KhoaDen has passed (mức 4 has KhoaDen = null, so it never
    // auto-unlocks here, matching "không mở lại trừ khi admin quyết định
    // khác").
    Task AutoUnlockExpired(DateTime now, CancellationToken ct);
}
