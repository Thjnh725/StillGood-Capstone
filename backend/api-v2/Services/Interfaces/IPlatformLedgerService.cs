namespace StillGood.Api.V2.Services.Interfaces;

// Read-only audit view of SoCaiSan, the platform-side ledger (voucher subsidy paid, commission earned,
// gateway fees the platform absorbed, and their reversals on refunds). Staff/Admin only.
public interface IPlatformLedgerService
{
    // Filtered, paged lines plus totals over the WHOLE filtered set (not just the page).
    Task<object> List(RequestActor actor, PlatformLedgerQuery q, CancellationToken ct);

    // One line with its source of funds: the order snapshot, the vouchers that produced the discount (and who
    // funded each), the seller-side ledger of the same order, and whether the books balance.
    Task<object> Detail(RequestActor actor, long id, CancellationToken ct);
}
