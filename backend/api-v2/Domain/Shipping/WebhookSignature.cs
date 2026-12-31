using System.Security.Cryptography;
using System.Text;
namespace StillGood.Api.V2.Domain.Shipping;

// How a carrier system proves a request is genuine. Both sides compute:
//   signature = hex( HMAC-SHA256( carrierSecret, "{unixTimestamp}.{eventId}.{sha256hex(body)}" ) )
// and send timestamp, event id, carrier code and signature as headers. The secret never travels; the timestamp
// limits how long a captured request can be replayed; the event id makes a replay inside that window harmless.
public static class WebhookSignature
{
    public static readonly TimeSpan MaxSkew = TimeSpan.FromMinutes(5);

    public static string BodyHash(ReadOnlySpan<byte> body) => Convert.ToHexString(SHA256.HashData(body)).ToLowerInvariant();

    public static string Sign(string secret, long unixSeconds, Guid eventId, string bodyHashHex)
    {
        var mac = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{unixSeconds}.{eventId:D}.{bodyHashHex}"));
        return Convert.ToHexString(mac).ToLowerInvariant();
    }

    public static bool IsFresh(long unixSeconds, DateTime nowUtc) =>
        (nowUtc - DateTimeOffset.FromUnixTimeSeconds(unixSeconds).UtcDateTime).Duration() <= MaxSkew;

    public static bool Matches(string expectedHex, string? givenHex) =>
        givenHex != null && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expectedHex), Encoding.ASCII.GetBytes(givenHex.Trim().ToLowerInvariant()));
}
