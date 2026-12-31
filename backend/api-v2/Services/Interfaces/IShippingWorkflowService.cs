namespace StillGood.Api.V2.Services.Interfaces;

// Who is acting. The workflow decides what each type may do (ShipmentAuthorization); the controller only says who it is.
//   SHIPPER   a delivery person, signed in with their own account (Id = MaShipper); may also be a dispatcher
//   CARRIER   a carrier system calling the signed webhook (CarrierId set); acts on behalf of a shipper it names
//   SIMULATOR the carrier simulator, same as CARRIER but allowed (in Development, by configuration) to skip the photo
//   ADMIN     marketplace staff (Id = MaNhanVien)
//   SELLER    the shop owner (Id = MaNguoiBan)
public sealed record ShipmentActor(string Type, int Id = 0, int? CarrierId = null);

// A BUSINESS action, never a target status. The workflow service alone decides the next state.
public sealed record ShipmentCommand(
    string Action,
    string MaVanDon,
    ShipmentActor Actor,
    Guid? EventId = null,          // idempotency key: the same event is applied once
    int? ShipperId = null,         // the shipper being assigned, or the shipper a carrier system acts for
    string? FailureReason = null,
    string? Note = null,           // shipper's free text; kept internal, never shown to buyer or seller
    DateTime? RescheduleAt = null,
    bool CodConfirmed = false,
    bool ProofBypass = false);

public sealed record ShipmentResult(object Shipment, bool Duplicate);

public interface IShippingWorkflowService
{
    // The single entry point that changes a version-2 shipment. Runs in one Serializable transaction: validates the
    // transition and the actor, applies the shipment and order changes, writes the history, and only after commit
    // sends notifications. Illegal transitions throw 409, wrong actors 403, bad input 400.
    Task<ShipmentResult> Execute(ShipmentCommand command, CancellationToken ct);
}
