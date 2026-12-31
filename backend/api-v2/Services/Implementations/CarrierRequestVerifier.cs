using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
namespace StillGood.Api.V2.Services.Implementations;

public sealed record VerifiedCarrierRequest(DonViVanChuyen Carrier, Guid EventId, bool Simulated, byte[] Body);

// Authenticates a request that comes from a carrier SYSTEM (not a person): carrier-specific secret, signed timestamp,
// event id and body hash. Everything that fails answers 401 with a reason code and without revealing the secret.
public sealed class CarrierRequestVerifier(V2DbContext db, IConfiguration configuration, IHostEnvironment env)
{
    public async Task<VerifiedCarrierRequest> Verify(HttpRequest request, CancellationToken ct)
    {
        string Header(string name) => request.Headers[name].ToString();
        var code = Header("X-Carrier-Code");
        var timestamp = Header("X-Timestamp");
        var signature = Header("X-Signature");
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(signature) || !long.TryParse(timestamp, out var ts) || !Guid.TryParse(Header("X-Event-Id"), out var eventId))
            throw new ApiException(401, "Thiếu thông tin xác thực của đơn vị vận chuyển.", "WEBHOOK_HEADERS_MISSING");
        var secret = configuration[$"Shipping:CarrierSecrets:{code}"];
        var carrier = string.IsNullOrEmpty(secret) ? null : await db.DonViVanChuyen.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonVi == code && x.TrangThai == "ACTIVE", ct);
        if (carrier == null)
            throw new ApiException(401, "Đơn vị vận chuyển không được phép gọi.", "WEBHOOK_UNKNOWN_CARRIER");
        if (!WebhookSignature.IsFresh(ts, DateTime.UtcNow))
            throw new ApiException(401, "Yêu cầu đã quá hạn hoặc đồng hồ lệch quá 5 phút.", "WEBHOOK_STALE");
        request.EnableBuffering();
        using var ms = new MemoryStream();
        await request.Body.CopyToAsync(ms, ct);
        var body = ms.ToArray();
        var expected = WebhookSignature.Sign(secret!, ts, eventId, WebhookSignature.BodyHash(body));
        if (!WebhookSignature.Matches(expected, signature))
            throw new ApiException(401, "Chữ ký không hợp lệ.", "WEBHOOK_BAD_SIGNATURE");
        // The simulator is a carrier that is explicitly listed as simulated, and only ever in Development.
        var simulated = env.IsDevelopment() && (configuration.GetSection("ShippingSimulation:SimulatedCarriers").Get<string[]>() ?? []).Contains(code);
        return new VerifiedCarrierRequest(carrier, eventId, simulated, body);
    }
}
