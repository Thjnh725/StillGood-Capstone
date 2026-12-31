using System.Security.Cryptography;
using System.Text;
namespace StillGood.Shipping.Api.Services;

// Same scheme the marketplace API uses (see its WebhookSignature):
//   signature = hex( HMAC-SHA256( carrierSecret, "{unixTimestamp}.{eventId}.{sha256hex(body)}" ) )
public static class Signing
{
    public static readonly TimeSpan MaxSkew = TimeSpan.FromMinutes(5);

    public static string BodyHash(ReadOnlySpan<byte> body) => Convert.ToHexString(SHA256.HashData(body)).ToLowerInvariant();

    public static string Sign(string secret, long ts, Guid eventId, string bodyHash) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{ts}.{eventId:D}.{bodyHash}"))).ToLowerInvariant();

    public static bool Matches(string expected, string? given) =>
        given != null && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(given.Trim().ToLowerInvariant()));

    // A restart-safe event id: the same intention (this parcel, this action, this delivery attempt) always gets the
    // same id, so repeating it after a crash is recognised by the marketplace as a duplicate and does nothing.
    public static Guid EventId(params object?[] parts) =>
        new(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join("|", parts)))[..16]);
}
