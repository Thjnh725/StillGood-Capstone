using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
namespace StillGood.Shipping.Api.Services;

// AUTO mode: plays the delivery person. It keeps NO state machine of its own. Each pass it asks the marketplace which
// parcels of each carrier are waiting for something, then performs the next legal action through the signed webhook
// v2, so every rule (legal transitions, attempts, COD, proof) is enforced by the marketplace, not by this program.
// Event ids are derived from (parcel, action, attempt), so a restart in the middle simply repeats harmlessly.
public sealed class AutoDriver(MarketplaceClient market, IOptions<SimulatorOptions> options, ActivityLog log, ILogger<AutoDriver> logger) : BackgroundService
{
    private const int MaxAttempts = 3;
    private readonly ConcurrentDictionary<string, DateTime> firstSeen = new();
    private readonly ConcurrentDictionary<string, byte> done = new();
    private int turn;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
        while (await timer.WaitForNextTickAsync(stop))
        {
            if (!options.Value.IsAuto)
                continue;
            try
            {
                foreach (var carrier in options.Value.Carriers)
                    await RunCarrier(carrier, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "AUTO pass failed.");
            }
        }
    }

    private async Task RunCarrier(CarrierCredential carrier, CancellationToken ct)
    {
        if (await market.Get(carrier, "shipments", ct) is not { ValueKind: JsonValueKind.Array } list || list.GetArrayLength() == 0)
            return;
        var shippers = (await market.Get(carrier, "shippers", ct))?.EnumerateArray().Select(x => x.GetProperty("maShipper").GetInt32()).ToList() ?? [];
        foreach (var s in list.EnumerateArray())
        {
            var code = s.GetProperty("maVanDon").GetString()!;
            var status = s.GetProperty("trangThai").GetString()!;
            var attempts = s.GetProperty("soLanGiao").GetInt32();
            var shipper = s.TryGetProperty("maShipper", out var m) && m.ValueKind == JsonValueKind.Number ? m.GetInt32() : (int?)null;
            var key = $"{code}|{status}|{attempts}";
            var seen = firstSeen.GetOrAdd(key, _ => DateTime.UtcNow);
            if (DateTime.UtcNow - seen < TimeSpan.FromSeconds(options.Value.StepDelaySeconds) || done.ContainsKey(key))
                continue;
            var step = Next(code, status, attempts);
            if (step == null)
                continue;
            if (step.Value.Action == "ASSIGN")
            {
                if (shippers.Count == 0)
                    continue;
                var ok = false;
                for (var i = 0; i < shippers.Count && !ok; i++)
                    ok = await Send(carrier, key, code, "ASSIGN", step.Value.Extra, shippers[(turn + i) % shippers.Count], attempts, ct);
                turn++;
                if (ok) done[key] = 1;
                continue;
            }
            if (shipper == null)
                continue;
            if (await Send(carrier, key, code, step.Value.Action, step.Value.Extra, shipper, attempts, ct))
                done[key] = 1;
        }
    }

    // The next action for a parcel in `status`, or null when the marketplace side (the shop) has to move next.
    private (string Action, object? Extra)? Next(string code, string status, int attempts) => status switch
    {
        "READY_FOR_PICKUP" => ("ASSIGN", null),
        "ASSIGNED" => ("PICKUP", null),
        "PICKED_UP" => ("START_TRANSIT", null),
        "IN_TRANSIT" => ("START_DELIVERY", null),
        "OUT_FOR_DELIVERY" => WillFail(code, attempts)
            ? ("FAIL_DELIVERY", new { failureReason = "CUSTOMER_NOT_HOME", note = "Mô phỏng: khách không có nhà" })
            : ("COMPLETE_DELIVERY", new { proofBypass = true, codConfirmed = true }),
        "DELIVERY_FAILED" => attempts < MaxAttempts
            ? ("RESCHEDULE", new { rescheduleAt = DateTime.UtcNow.AddMinutes(10) })
            : ("START_RETURN", null),
        "RESCHEDULED" => ("START_DELIVERY", null),
        "RETURNING" => ("ARRIVE_RETURN", null),
        _ => null,
    };

    private bool WillFail(string code, int attempts)
    {
        var rate = options.Value.FailureRate;
        if (rate <= 0) return false;
        if (rate >= 1) return true;
        var h = SHA256.HashData(Encoding.UTF8.GetBytes($"{code}|{attempts}"));
        return BitConverter.ToUInt32(h, 0) / (double)uint.MaxValue < rate;
    }

    private async Task<bool> Send(CarrierCredential carrier, string key, string code, string action, object? extra, int? shipperId, int attempts, CancellationToken ct)
    {
        var payload = new Dictionary<string, object?> { ["maVanDon"] = code, ["action"] = action, ["shipperId"] = shipperId };
        if (extra != null)
            foreach (var p in extra.GetType().GetProperties())
                payload[char.ToLowerInvariant(p.Name[0]) + p.Name[1..]] = p.GetValue(extra);
        var (status, body) = await market.Event(carrier, payload, Signing.EventId(carrier.Code, code, action, attempts, shipperId), ct);
        var ok = status is >= 200 and < 300;
        log.Add($"{carrier.Code} {code} {action} -> {(ok ? "OK" : $"{status} {Trim(body)}")}");
        return ok;
    }

    private static string Trim(string s) => s.Length > 140 ? s[..140] : s;
}

public sealed class ActivityLog
{
    private readonly ConcurrentQueue<string> lines = new();
    public void Add(string line)
    {
        lines.Enqueue($"{DateTime.Now:HH:mm:ss} {line}");
        while (lines.Count > 60 && lines.TryDequeue(out _)) { }
    }
    public IReadOnlyList<string> Recent => lines.ToArray();
}
