namespace StillGood.Api.V2.Domain.Shipping;

// The logistics lifecycle of one DELIVERY shipment (DonGiaoTanNoi.TrangThaiVanChuyen), kept apart from the
// commercial lifecycle of the order (DonHang.TrangThaiDonHang). This file is the ONLY place that says which
// transitions are legal; ShippingWorkflowService consults it and nothing else ever assigns a status.

public static class ShipmentStatus
{
    public const string WaitingAssignment = "WAITING_ASSIGNMENT";   // created at checkout, goods not ready yet
    public const string ReadyForPickup = "READY_FOR_PICKUP";        // seller packed it; waiting in the carrier pool
    public const string Assigned = "ASSIGNED";                      // a shipper is responsible
    public const string PickedUp = "PICKED_UP";
    public const string InTransit = "IN_TRANSIT";
    public const string OutForDelivery = "OUT_FOR_DELIVERY";
    public const string Delivered = "DELIVERED";                    // terminal
    public const string DeliveryFailed = "DELIVERY_FAILED";
    public const string Rescheduled = "RESCHEDULED";
    public const string Returning = "RETURNING";
    public const string Returned = "RETURNED";                      // terminal
    public const string Cancelled = "CANCELLED";                    // terminal

    public static readonly string[] All =
    [
        WaitingAssignment, ReadyForPickup, Assigned, PickedUp, InTransit, OutForDelivery,
        Delivered, DeliveryFailed, Rescheduled, Returning, Returned, Cancelled,
    ];

    public static bool IsTerminal(string status) => status is Delivered or Returned or Cancelled;
}

// Business actions. Clients send one of these; they never send "the status I want".
public static class ShipmentAction
{
    public const string MarkReady = "MARK_READY";             // seller: goods packed
    public const string Accept = "ACCEPT";                    // shipper claims from the pool
    public const string Assign = "ASSIGN";                    // dispatcher/admin assigns or reassigns
    public const string Pickup = "PICKUP";
    public const string StartTransit = "START_TRANSIT";
    public const string StartDelivery = "START_DELIVERY";     // also used to deliver again after RESCHEDULED
    public const string CompleteDelivery = "COMPLETE_DELIVERY";
    public const string FailDelivery = "FAIL_DELIVERY";
    public const string Reschedule = "RESCHEDULE";
    public const string StartReturn = "START_RETURN";
    public const string ArriveReturn = "ARRIVE_RETURN";       // the shipper brought the goods back to the shop
    public const string CompleteReturn = "COMPLETE_RETURN";   // the seller confirms receiving them
    public const string Cancel = "CANCEL";                    // only the order-cancellation flows raise this

    public static readonly string[] All =
    [
        MarkReady, Accept, Assign, Pickup, StartTransit, StartDelivery, CompleteDelivery, FailDelivery,
        Reschedule, StartReturn, ArriveReturn, CompleteReturn, Cancel,
    ];
}

public static class ShipmentStateMachine
{
    private static readonly Dictionary<(string From, string Action), string> Table = new()
    {
        [(ShipmentStatus.WaitingAssignment, ShipmentAction.MarkReady)] = ShipmentStatus.ReadyForPickup,
        [(ShipmentStatus.ReadyForPickup, ShipmentAction.Accept)] = ShipmentStatus.Assigned,
        [(ShipmentStatus.ReadyForPickup, ShipmentAction.Assign)] = ShipmentStatus.Assigned,
        [(ShipmentStatus.Assigned, ShipmentAction.Assign)] = ShipmentStatus.Assigned,        // reassign before pickup
        [(ShipmentStatus.Assigned, ShipmentAction.Pickup)] = ShipmentStatus.PickedUp,
        [(ShipmentStatus.PickedUp, ShipmentAction.StartTransit)] = ShipmentStatus.InTransit,
        [(ShipmentStatus.InTransit, ShipmentAction.StartDelivery)] = ShipmentStatus.OutForDelivery,
        [(ShipmentStatus.OutForDelivery, ShipmentAction.CompleteDelivery)] = ShipmentStatus.Delivered,
        [(ShipmentStatus.OutForDelivery, ShipmentAction.FailDelivery)] = ShipmentStatus.DeliveryFailed,
        [(ShipmentStatus.DeliveryFailed, ShipmentAction.Reschedule)] = ShipmentStatus.Rescheduled,
        [(ShipmentStatus.DeliveryFailed, ShipmentAction.StartReturn)] = ShipmentStatus.Returning,
        [(ShipmentStatus.Rescheduled, ShipmentAction.StartDelivery)] = ShipmentStatus.OutForDelivery,
        [(ShipmentStatus.Returning, ShipmentAction.ArriveReturn)] = ShipmentStatus.Returning,  // stays RETURNING, stamps the arrival
        [(ShipmentStatus.Returning, ShipmentAction.CompleteReturn)] = ShipmentStatus.Returned,
        [(ShipmentStatus.WaitingAssignment, ShipmentAction.Cancel)] = ShipmentStatus.Cancelled,
        [(ShipmentStatus.ReadyForPickup, ShipmentAction.Cancel)] = ShipmentStatus.Cancelled,
        [(ShipmentStatus.Assigned, ShipmentAction.Cancel)] = ShipmentStatus.Cancelled,
    };

    public static bool TryTransition(string from, string action, out string to) => Table.TryGetValue((from, action), out to!);

    // Actions that are legal from `from`, in a stable order: what a client may offer as the next buttons.
    public static IReadOnlyList<string> Allowed(string from) =>
        ShipmentAction.All.Where(a => Table.ContainsKey((from, a))).ToList();

    public static IReadOnlyCollection<(string From, string Action, string To)> Transitions =>
        Table.Select(kv => (kv.Key.From, kv.Key.Action, kv.Value)).ToList();
}

// Which order status follows a shipment action (null = the order status does not change).
public static class ShipmentOrderMapping
{
    public static string? OrderStatusAfter(string action) => action switch
    {
        ShipmentAction.MarkReady => "READY_FOR_DELIVERY",
        ShipmentAction.Pickup => "SHIPPING",
        ShipmentAction.CompleteDelivery => "COMPLETED",
        ShipmentAction.StartReturn => "RETURN_PENDING",
        ShipmentAction.CompleteReturn => "RETURNED",
        _ => null,
    };
}

// Pure delivery rules: attempts, reasons, rescheduling, returning.
public static class DeliveryRules
{
    public static readonly string[] FailureReasons =
    [
        "CUSTOMER_UNREACHABLE", "CUSTOMER_NOT_HOME", "CUSTOMER_RESCHEDULE", "CUSTOMER_REJECTED",
        "WRONG_ADDRESS", "DELIVERY_ISSUE", "OTHER",
    ];

    public static bool IsFailureReason(string? code) => code != null && FailureReasons.Contains(code);

    // Plain Vietnamese for the buyer and the seller; the shipper's own note is never shown to them.
    public static string ReasonLabel(string? code) => code switch
    {
        "CUSTOMER_UNREACHABLE" => "Không liên lạc được với người nhận",
        "CUSTOMER_NOT_HOME" => "Người nhận không có nhà",
        "CUSTOMER_RESCHEDULE" => "Người nhận hẹn giao lại vào lúc khác",
        "CUSTOMER_REJECTED" => "Người nhận từ chối nhận hàng",
        "WRONG_ADDRESS" => "Địa chỉ giao hàng chưa chính xác",
        "DELIVERY_ISSUE" => "Gặp sự cố trong quá trình giao hàng",
        "OTHER" => "Lý do khác",
        _ => "Giao hàng chưa thành công",
    };

    // attemptsStarted = how many deliveries have been started so far (the failed one included).
    public static bool CanReschedule(int attemptsStarted, int maxAttempts) => attemptsStarted < maxAttempts;

    // Returning needs either every attempt used up, or a customer who refused the parcel.
    public static bool CanStartReturn(int attemptsStarted, int maxAttempts, string? lastFailureReason) =>
        attemptsStarted >= maxAttempts || lastFailureReason == "CUSTOMER_REJECTED";

    // A new delivery slot must be in the future and not absurdly far away.
    public static bool IsValidRescheduleTime(DateTime now, DateTime when, int maxDays = 7) => when > now && when <= now.AddDays(maxDays);

    // A rescheduled delivery may start a little before its slot, never long before.
    public static bool MayStartRescheduled(DateTime now, DateTime slot, TimeSpan? early = null) => now >= slot - (early ?? TimeSpan.FromHours(2));
}

// The original (version 1) workflow: carrier-driven and permissive. Kept ONLY for shipments that already exist,
// but now validated, so a stray or replayed message cannot move one backwards or skip a step.
public static class LegacyShipmentFlow
{
    private static readonly Dictionary<string, string[]> Next = new()
    {
        ["WAITING_ASSIGNMENT"] = ["ASSIGNED"],
        ["ASSIGNED"] = ["PICKED_UP"],
        ["PICKED_UP"] = ["IN_TRANSIT"],
        ["IN_TRANSIT"] = ["DELIVERED", "DELIVERY_FAILED"],
        ["DELIVERY_FAILED"] = ["IN_TRANSIT", "DELIVERED", "DELIVERY_FAILED"],
    };

    // The old mock carrier (and any old client) reports a failed drop as FAILED; the database knows DELIVERY_FAILED.
    public static string Canonical(string reported) => reported == "FAILED" ? "DELIVERY_FAILED" : reported;

    public static bool IsAllowed(string from, string to) => Next.TryGetValue(from, out var allowed) && allowed.Contains(to);
}
