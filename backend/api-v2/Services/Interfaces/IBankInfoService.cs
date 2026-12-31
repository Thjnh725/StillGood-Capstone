namespace StillGood.Api.V2.Services.Interfaces;

// Bank details for a manual refund. The buyer who owns the complaint writes them and sees them masked; only staff/admin
// can read them in full, and each full read is logged. Sellers and other buyers can do neither.
public interface IBankInfoService
{
    Task Save(RequestActor actor, int complaintId, BankInfoRequest r, CancellationToken ct);
    Task<object> Masked(RequestActor actor, int complaintId, CancellationToken ct);
    Task<object> Reveal(RequestActor actor, int complaintId, CancellationToken ct);
}
