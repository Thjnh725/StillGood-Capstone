namespace StillGood.Api.V2.Services.Interfaces;

public interface IShippingService
{
    object Methods();
    Task<ShippingEvaluationResponse> Evaluate(RequestActor actor, ShippingEvaluationRequest request, CancellationToken ct);
    Task<object> Carriers(RequestActor actor, CancellationToken ct);
    Task<object> AdminCarriers(RequestActor actor, CancellationToken ct);
    Task<DonViVanChuyen> CreateCarrier(RequestActor actor, CarrierRequest r, CancellationToken ct);
    Task<DonViVanChuyen> UpdateCarrier(RequestActor actor, int id, CarrierRequest r, CancellationToken ct);
    Task<object> Tracking(RequestActor actor, int id, CancellationToken ct);
    Task<ShippingFeeResponse> CalculateFee(RequestActor actor, ShippingFeeRequest r, CancellationToken ct);
    Task<DonGiaoTanNoi> CreateShipment(RequestActor actor, ShipmentRequest r, CancellationToken ct);
    Task<int> Webhook(ShippingWebhookRequest r, CancellationToken ct);
    /// Workflow v2: fixes fee, COD and carrier at checkout without contacting any carrier.
    Task PrepareShipment(DonHang order, DonGiaoTanNoi delivery, int weightGrams, int? preferredCarrierId, CancellationToken ct);
    /// Assigns a carrier immediately at checkout, matching how marketplaces like
    /// Shopee auto-dispatch instead of making the seller pick a carrier per order.
    /// Uses preferredCarrierId if given (legacy clients that still pick one),
    /// otherwise ranks active carriers by served region, then manual priority,
    /// then lowest base cost, then best delivery success rate (see
    /// DELIVERY_WORKFLOW.md §3.2). No-ops (stays WAITING_ASSIGNMENT for the
    /// seller to assign manually) if no carrier is active and none was preferred.
    Task AutoAssignCarrier(DonHang order, DonGiaoTanNoi delivery, int weightGrams, int? preferredCarrierId, CancellationToken ct);
}

