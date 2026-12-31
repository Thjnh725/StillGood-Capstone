namespace StillGood.Api.V2.Services.Interfaces;

public interface IApprovalService
{
    Task<object> Sellers(RequestActor actor, CancellationToken ct);
    Task Seller(RequestActor actor, int id, StatusRequest r, CancellationToken ct);
    Task<object> Stores(RequestActor actor, CancellationToken ct);
    Task Store(RequestActor actor, int id, StatusRequest r, CancellationToken ct);
    // Operational snapshot only — order/approval/complaint counts from data
    // that already exists. Not the full FINANCE_AND_DISPUTES_SPEC.md §6
    // dashboard (GMV, commission, settlement), which needs the wallet/
    // commission tables that don't exist yet.
    Task<object> Overview(RequestActor actor, CancellationToken ct);

    // FINANCE_AND_DISPUTES_SPEC.md §6.2 "Theo từng cửa hàng" — the subset
    // that's real today (GMV, hoa hồng, số dư); vi phạm/mức chế tài stay out
    // until that system exists.
    Task<object> StoreFinance(RequestActor actor, CancellationToken ct);
}

