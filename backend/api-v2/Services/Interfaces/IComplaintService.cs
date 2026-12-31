namespace StillGood.Api.V2.Services.Interfaces;

public interface IComplaintService
{
    Task<object> Get(RequestActor actor, CancellationToken ct);
    Task<object> Get(RequestActor actor, int id, CancellationToken ct);
    Task<KhieuNai> Create(RequestActor actor, ComplaintRequest r, CancellationToken ct);
    Task Status(RequestActor actor, int id, ComplaintStatusRequest r, CancellationToken ct);
    Task Evidence(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct);

    // Seller (own store's complaints only): answer while the complaint waits for them, accept the result so
    // the buyer need not wait out the appeal period, or appeal an acceptance once.
    Task SellerResponse(RequestActor actor, int id, ComplaintSellerResponseRequest r, CancellationToken ct);
    Task SellerAcceptResult(RequestActor actor, int id, CancellationToken ct);
    Task Appeal(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct);

    // Replacement goods: the seller (tier 1) or staff (complaint) records the hand-over, the buyer confirms receipt or says it
    // never came, and staff verify what was not confirmed. Receipt is never assumed from a timeout.
    Task Replacement(RequestActor actor, int id, ComplaintReplacementRequest r, CancellationToken ct);
    Task ConfirmReplacement(RequestActor actor, int id, CancellationToken ct);
    Task ReplacementNotReceived(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct);
    Task VerifyReplacement(RequestActor actor, int id, ComplaintReplacementVerifyRequest r, CancellationToken ct);

    // The seller has no replacement to give: the buyer takes a refund into the wallet or asks an admin to decide.
    Task ReplacementUnavailable(RequestActor actor, int id, ComplaintReplacementUnavailableRequest r, CancellationToken ct);
    Task ReplacementToRefund(RequestActor actor, int id, CancellationToken ct);
    Task ReplacementUnavailableDispute(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct);
    // Goods that came back are inspected before they count as stock again.
    Task InspectReturnedGoods(RequestActor actor, int id, ComplaintReturnedGoodsRequest r, CancellationToken ct);

    // Buyer: take a request back before anything irreversible happened, or ask once for a rejection to be reviewed again.
    Task Withdraw(RequestActor actor, int id, ComplaintWithdrawRequest r, CancellationToken ct);
    Task RequestReview(RequestActor actor, int id, ComplaintEvidenceRequest r, CancellationToken ct);

    // Called periodically by ComplaintDeadlineWorker: closes complaints whose buyer never supplied the evidence
    // asked for, and lets staff decide once the seller's time to respond has run out.
    Task ProcessDeadlines(DateTime now, CancellationToken ct);
}

