using System.Reflection;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Domain.Shipping;

// Pure shipping tests: the state machine, the delivery rules, the webhook signature and the internal shipping tariff.
// No database, no network. The cases that need real orders live in ship-e2e.mjs.
public static class ShippingUnitTests
{
    public static void Run(Action<bool, string> check)
    {
        // ---- the full transition matrix, written independently of the table under test
        var legal = new HashSet<(string, string, string)>
        {
            ("WAITING_ASSIGNMENT", "MARK_READY", "READY_FOR_PICKUP"),
            ("READY_FOR_PICKUP", "ACCEPT", "ASSIGNED"), ("READY_FOR_PICKUP", "ASSIGN", "ASSIGNED"), ("ASSIGNED", "ASSIGN", "ASSIGNED"),
            ("ASSIGNED", "PICKUP", "PICKED_UP"), ("PICKED_UP", "START_TRANSIT", "IN_TRANSIT"), ("IN_TRANSIT", "START_DELIVERY", "OUT_FOR_DELIVERY"),
            ("OUT_FOR_DELIVERY", "COMPLETE_DELIVERY", "DELIVERED"), ("OUT_FOR_DELIVERY", "FAIL_DELIVERY", "DELIVERY_FAILED"),
            ("DELIVERY_FAILED", "RESCHEDULE", "RESCHEDULED"), ("DELIVERY_FAILED", "START_RETURN", "RETURNING"),
            ("RESCHEDULED", "START_DELIVERY", "OUT_FOR_DELIVERY"), ("RETURNING", "ARRIVE_RETURN", "RETURNING"), ("RETURNING", "COMPLETE_RETURN", "RETURNED"),
            ("WAITING_ASSIGNMENT", "CANCEL", "CANCELLED"), ("READY_FOR_PICKUP", "CANCEL", "CANCELLED"), ("ASSIGNED", "CANCEL", "CANCELLED"),
        };
        var wrong = 0;
        foreach (var from in ShipmentStatus.All)
            foreach (var action in ShipmentAction.All)
            {
                var ok = ShipmentStateMachine.TryTransition(from, action, out var to);
                var expected = legal.FirstOrDefault(x => x.Item1 == from && x.Item2 == action);
                if (ok != (expected != default) || ok && to != expected.Item3) { wrong++; Console.WriteLine($"   matrix mismatch: {from} + {action} -> {(ok ? to : "illegal")}"); }
            }
        check(wrong == 0, $"shipping matrix: all {ShipmentStatus.All.Length * ShipmentAction.All.Length} (status, action) pairs behave as specified");
        check(ShipmentStatus.All.Where(ShipmentStatus.IsTerminal).All(s => ShipmentStateMachine.Allowed(s).Count == 0), "shipping: DELIVERED, RETURNED and CANCELLED accept no action at all");
        check(!ShipmentStateMachine.TryTransition("ASSIGNED", "COMPLETE_DELIVERY", out _), "shipping: ASSIGNED -> DELIVERED is impossible (the old webhook allowed it)");
        check(!ShipmentStateMachine.TryTransition("DELIVERED", "START_TRANSIT", out _), "shipping: DELIVERED -> IN_TRANSIT is impossible (backwards)");
        check(!ShipmentStateMachine.TryTransition("CANCELLED", "PICKUP", out _), "shipping: CANCELLED -> PICKED_UP is impossible");
        check(!ShipmentStateMachine.TryTransition("RETURNED", "COMPLETE_DELIVERY", out _), "shipping: RETURNED -> DELIVERED is impossible");
        check(!ShipmentStateMachine.TryTransition("PICKED_UP", "CANCEL", out _) && !ShipmentStateMachine.TryTransition("OUT_FOR_DELIVERY", "CANCEL", out _), "shipping: a parcel on the road cannot be cancelled by an order cancellation");
        check(ShipmentStatus.All.Length == 12 && ShipmentStatus.All.Distinct().Count() == 12, "shipping: twelve distinct statuses");

        // ---- order status that follows each action
        check(ShipmentOrderMapping.OrderStatusAfter("MARK_READY") == "READY_FOR_DELIVERY" && ShipmentOrderMapping.OrderStatusAfter("PICKUP") == "SHIPPING"
              && ShipmentOrderMapping.OrderStatusAfter("COMPLETE_DELIVERY") == "COMPLETED" && ShipmentOrderMapping.OrderStatusAfter("START_RETURN") == "RETURN_PENDING"
              && ShipmentOrderMapping.OrderStatusAfter("COMPLETE_RETURN") == "RETURNED", "shipping: order status follows the shipment exactly as designed");
        check(new[] { "ACCEPT", "START_TRANSIT", "START_DELIVERY", "FAIL_DELIVERY", "RESCHEDULE", "ARRIVE_RETURN", "ASSIGN", "CANCEL" }.All(a => ShipmentOrderMapping.OrderStatusAfter(a) == null),
            "shipping: the other actions leave the order status alone");

        // ---- attempts, failures, rescheduling, return
        check(DeliveryRules.CanReschedule(1, 3) && DeliveryRules.CanReschedule(2, 3) && !DeliveryRules.CanReschedule(3, 3), "attempts: reschedule while fewer than 3 attempts used");
        check(!DeliveryRules.CanStartReturn(1, 3, "CUSTOMER_NOT_HOME") && !DeliveryRules.CanStartReturn(2, 3, "WRONG_ADDRESS"), "return: not allowed after 1 or 2 ordinary failures");
        check(DeliveryRules.CanStartReturn(3, 3, "CUSTOMER_NOT_HOME"), "return: allowed once all 3 attempts are used");
        check(DeliveryRules.CanStartReturn(1, 3, "CUSTOMER_REJECTED"), "return: allowed early when the customer refused the parcel");
        check(DeliveryRules.FailureReasons.Length == 7 && DeliveryRules.FailureReasons.All(r => DeliveryRules.ReasonLabel(r).Length >= 10 && DeliveryRules.IsFailureReason(r)), "failure reasons: seven codes, each with a Vietnamese label");
        check(!DeliveryRules.IsFailureReason("SOMETHING_ELSE") && !DeliveryRules.IsFailureReason(null) && !DeliveryRules.IsFailureReason(""), "failure reasons: unknown or empty code is rejected");
        var now = new DateTime(2026, 10, 20, 8, 0, 0, DateTimeKind.Utc);
        check(DeliveryRules.IsValidRescheduleTime(now, now.AddHours(2)) && DeliveryRules.IsValidRescheduleTime(now, now.AddDays(7)), "reschedule time: a slot within 7 days is valid");
        check(!DeliveryRules.IsValidRescheduleTime(now, now.AddMinutes(-1)) && !DeliveryRules.IsValidRescheduleTime(now, now) && !DeliveryRules.IsValidRescheduleTime(now, now.AddDays(8)), "reschedule time: past, now and beyond 7 days are invalid");
        check(DeliveryRules.MayStartRescheduled(now, now.AddHours(1)) && DeliveryRules.MayStartRescheduled(now, now.AddHours(2)) && !DeliveryRules.MayStartRescheduled(now, now.AddHours(3)), "rescheduled delivery: may start at most 2 hours before the slot");

        // ---- the original workflow, now validated
        check(LegacyShipmentFlow.Canonical("FAILED") == "DELIVERY_FAILED" && LegacyShipmentFlow.Canonical("DELIVERED") == "DELIVERED", "webhook v1: FAILED is stored as DELIVERY_FAILED (the database never knew 'FAILED')");
        check(LegacyShipmentFlow.IsAllowed("ASSIGNED", "PICKED_UP") && LegacyShipmentFlow.IsAllowed("PICKED_UP", "IN_TRANSIT") && LegacyShipmentFlow.IsAllowed("IN_TRANSIT", "DELIVERED"), "webhook v1: the normal chain is accepted");
        check(!LegacyShipmentFlow.IsAllowed("ASSIGNED", "DELIVERED") && !LegacyShipmentFlow.IsAllowed("DELIVERED", "IN_TRANSIT") && !LegacyShipmentFlow.IsAllowed("DELIVERED", "PICKED_UP") && !LegacyShipmentFlow.IsAllowed("CANCELLED", "PICKED_UP"),
            "webhook v1: skipping a step, going backwards and touching a cancelled parcel are rejected");

        // ---- webhook v2 signature
        const string secret = "unit-test-secret";
        var body = System.Text.Encoding.UTF8.GetBytes("{\"maVanDon\":\"ABC\",\"action\":\"PICKUP\"}");
        var hash = WebhookSignature.BodyHash(body);
        var ev = Guid.Parse("11111111-2222-3333-4444-555555555555");
        long ts = 1_800_000_000;
        var sig = WebhookSignature.Sign(secret, ts, ev, hash);
        check(WebhookSignature.Matches(sig, WebhookSignature.Sign(secret, ts, ev, hash)), "signature: the same inputs verify");
        check(!WebhookSignature.Matches(sig, WebhookSignature.Sign("other-secret", ts, ev, hash)), "signature: a different carrier secret fails");
        check(!WebhookSignature.Matches(sig, WebhookSignature.Sign(secret, ts + 1, ev, hash)), "signature: a different timestamp fails");
        check(!WebhookSignature.Matches(sig, WebhookSignature.Sign(secret, ts, Guid.NewGuid(), hash)), "signature: a different event id fails");
        check(!WebhookSignature.Matches(sig, WebhookSignature.Sign(secret, ts, ev, WebhookSignature.BodyHash(System.Text.Encoding.UTF8.GetBytes("{\"maVanDon\":\"ABC\",\"action\":\"COMPLETE_DELIVERY\"}")))), "signature: a tampered body fails");
        check(!WebhookSignature.Matches(sig, null) && !WebhookSignature.Matches(sig, "") && !WebhookSignature.Matches(sig, "zz"), "signature: missing or malformed signature fails");
        var at = DateTimeOffset.FromUnixTimeSeconds(ts).UtcDateTime;
        check(WebhookSignature.IsFresh(ts, at) && WebhookSignature.IsFresh(ts, at.AddMinutes(4)) && WebhookSignature.IsFresh(ts, at.AddMinutes(-4)), "timestamp: within 5 minutes either way is fresh");
        check(!WebhookSignature.IsFresh(ts, at.AddMinutes(6)) && !WebhookSignature.IsFresh(ts, at.AddMinutes(-6)), "timestamp: older or newer than 5 minutes is rejected (replay / clock skew)");

        ShippingPricingTests.Run(check);

        // ---- estimated delivery window (ETA): one calculator, deterministic from service + distance + server clock
        var t0 = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        double H(DateTime x) => (x - t0).TotalHours;
        var e = ShippingEtaCalculator.Estimate("STANDARD", 3, t0);
        check(H(e.From) == 24 && H(e.To) == 48, "eta: STANDARD 3 km = 24-48 h");
        e = ShippingEtaCalculator.Estimate("STANDARD", 8, t0);
        check(H(e.From) == 30 && H(e.To) == 54, "eta: STANDARD 8 km = +6 h");
        e = ShippingEtaCalculator.Estimate("STANDARD", 12, t0);
        check(H(e.From) == 36 && H(e.To) == 60, "eta: STANDARD >10 km = +12 h");
        e = ShippingEtaCalculator.Estimate("EXPRESS", 3, t0);
        check(H(e.From) == 4 && H(e.To) == 8, "eta: EXPRESS 3 km = 4-8 h");
        e = ShippingEtaCalculator.Estimate("EXPRESS", 8, t0);
        check(H(e.From) == 6 && H(e.To) == 10, "eta: EXPRESS 8 km = +2 h");
        e = ShippingEtaCalculator.Estimate("EXPRESS", 12, t0);
        check(H(e.From) == 8 && H(e.To) == 12, "eta: EXPRESS >10 km = +4 h");
        e = ShippingEtaCalculator.Estimate("STANDARD", 5, t0);
        check(H(e.To) == 48 && ShippingEtaCalculator.Estimate("STANDARD", 10, t0).To == t0.AddHours(54), "eta: band edges (5 km none, 10 km is the middle band)");
        e = ShippingEtaCalculator.Estimate("EXPRESS", ShippingPricing.DistanceKm(null, null, 10m, 106m), t0);
        check(H(e.From) == 4 && H(e.To) == 8, "eta: missing coordinates use the 5 km fallback (no extra hours)");
        DeadlockRetryTests(check);
    }

    // SqlException has no public constructor; build one the way the driver does so the retry rules are tested against the real type.
    private static SqlException Sql(int number, string message = "test")
    {
        var errorCtor = typeof(SqlError).GetConstructors(BindingFlags.NonPublic | BindingFlags.Instance).First(c => c.GetParameters()[0].ParameterType == typeof(int));
        var args = errorCtor.GetParameters().Select((p, i) => i == 0 ? number : p.ParameterType == typeof(string) ? (object)message : p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType)! : null!).ToArray();
        var error = errorCtor.Invoke(args);
        var collection = (SqlErrorCollection)Activator.CreateInstance(typeof(SqlErrorCollection), true)!;
        typeof(SqlErrorCollection).GetMethod("Add", BindingFlags.NonPublic | BindingFlags.Instance)!.Invoke(collection, [error]);
        var create = typeof(SqlException).GetMethod("CreateException", BindingFlags.NonPublic | BindingFlags.Static, [typeof(SqlErrorCollection), typeof(string)])!;
        return (SqlException)create.Invoke(null, [collection, "16.0"])!;
    }

    private static void DeadlockRetryTests(Action<bool, string> check)
    {
        var deadlock = Sql(1205);
        check(DeadlockRetry.IsDeadlock(deadlock) && deadlock.Number == 1205, "deadlock retry: a SQL 1205 is recognised");
        check(DeadlockRetry.IsDeadlock(new DbUpdateException("x", deadlock)) && DeadlockRetry.IsDeadlock(new InvalidOperationException("y", new DbUpdateException("x", deadlock))), "deadlock retry: ...even wrapped by EF");
        check(!DeadlockRetry.IsDeadlock(Sql(-2)) && !DeadlockRetry.IsDeadlock(Sql(2601)) && !DeadlockRetry.IsDeadlock(Sql(547)) && !DeadlockRetry.IsDeadlock(new Exception("x")) && !DeadlockRetry.IsDeadlock(null), "deadlock retry: a timeout (-2), unique/check violations and ordinary errors are NOT deadlocks");
        var none = (Func<int, TimeSpan>)(_ => TimeSpan.Zero);

        var calls = 0; var cleared = 0;
        var ok = DeadlockRetry.Run(() => { calls++; return calls == 1 ? throw new DbUpdateException("x", Sql(1205)) : Task.FromResult("done"); }, () => cleared++, CancellationToken.None, none).GetAwaiter().GetResult();
        check(ok == "done" && calls == 2 && cleared == 1, $"deadlock retry: deadlock then success = 2 tries, state cleared once (tries {calls}, cleared {cleared})");

        calls = 0; cleared = 0; Exception? thrown = null;
        try { DeadlockRetry.Run<string>(() => { calls++; throw Sql(1205); }, () => cleared++, CancellationToken.None, none).GetAwaiter().GetResult(); } catch (Exception e) { thrown = e; }
        check(calls == 3 && cleared == 2 && DeadlockRetry.IsDeadlock(thrown), $"deadlock retry: three deadlocks = exactly 3 tries, then the failure is returned (tries {calls})");

        foreach (var (name, make) in new (string, Func<Exception>)[] { ("timeout -2", () => Sql(-2)), ("business 409", () => new ApiException(409, "no", "ILLEGAL_TRANSITION")), ("authorization 403", () => new ApiException(403, "no")),
                     ("unique violation", () => new DbUpdateException("x", Sql(2627))), ("validation 400", () => new ApiException(400, "bad")), ("cancellation", () => new OperationCanceledException()) })
        {
            calls = 0;
            try { DeadlockRetry.Run<string>(() => { calls++; throw make(); }, null, CancellationToken.None, none).GetAwaiter().GetResult(); } catch { }
            check(calls == 1, $"deadlock retry: {name} is never retried (tries {calls})");
        }
        using var cts = new CancellationTokenSource(); calls = 0;
        try { DeadlockRetry.Run<string>(() => { calls++; cts.Cancel(); throw Sql(1205); }, null, cts.Token, none).GetAwaiter().GetResult(); } catch { }
        check(calls == 1, "deadlock retry: a cancelled request is not retried");
        var d1 = Enumerable.Range(0, 200).Select(_ => DeadlockRetry.DefaultBackoff(1).TotalMilliseconds).ToList();
        var d2 = Enumerable.Range(0, 200).Select(_ => DeadlockRetry.DefaultBackoff(2).TotalMilliseconds).ToList();
        check(d1.All(x => x is >= 50 and <= 100) && d2.All(x => x is >= 100 and <= 250) && DeadlockRetry.MaxAttempts == 3, "deadlock retry: short jittered backoff (50-100 ms, then 100-250 ms), 3 attempts in total");
        check(ShippingOutboxDuplicateRules(), "outbox: only a duplicate on UX_HTD_LoaiDon counts as 'already queued'");
    }

    private static bool ShippingOutboxDuplicateRules()
    {
        var yes = Sql(2601, "Cannot insert duplicate key row in object 'dbo.HopThuDiVanChuyen' with unique index 'UX_HTD_LoaiDon'.");
        var yes2 = Sql(2627, "Violation of UNIQUE KEY constraint 'UX_HTD_LoaiDon'.");
        var otherIndex = Sql(2601, "Cannot insert duplicate key row in object 'dbo.LichSuVanChuyen' with unique index 'UX_LSVC_MaSuKien'.");
        return ShipmentOps.IsOutboxDuplicate(yes) && ShipmentOps.IsOutboxDuplicate(yes2) && ShipmentOps.IsOutboxDuplicate(new DbUpdateException("x", yes))
            && !ShipmentOps.IsOutboxDuplicate(otherIndex) && !ShipmentOps.IsOutboxDuplicate(Sql(1205)) && !ShipmentOps.IsOutboxDuplicate(Sql(-2)) && !ShipmentOps.IsOutboxDuplicate(new Exception("x"));
    }
}
