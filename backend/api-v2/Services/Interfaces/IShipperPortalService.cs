using StillGood.Api.V2.DTOs.Shipping;
namespace StillGood.Api.V2.Services.Interfaces;

// Read side of the shipper portal, plus shipper account management for admins and dispatchers.
public interface IShipperPortalService
{
    Task<object> Me(RequestActor actor, CancellationToken ct);
    Task<object> SetWorkStatus(RequestActor actor, string status, CancellationToken ct);
    Task<object> List(RequestActor actor, string tab, CancellationToken ct);
    Task<object> Detail(RequestActor actor, string maVanDon, CancellationToken ct);
    // Buyer (own order), seller (own shop), admin/staff: the shipment as seen outside logistics.
    Task<object> OrderShipment(RequestActor actor, int orderId, CancellationToken ct);
    Task<string> ShipmentCodeForSeller(RequestActor actor, int orderId, CancellationToken ct);
    // Dispatcher (own carrier) or admin: the shippers that can be assigned, with how many active parcels each has.
    Task<object> Shippers(RequestActor actor, int? carrierId, CancellationToken ct);
    Task<object> ShipperDetail(RequestActor actor, int shipperId, CancellationToken ct);
    Task<object> DispatchQueue(RequestActor actor, int? carrierId, CancellationToken ct);
    Task<object> CreateShipper(RequestActor actor, CreateShipperRequest r, CancellationToken ct);
    Task<object> SetShipperStatus(RequestActor actor, int shipperId, string status, CancellationToken ct);
}
