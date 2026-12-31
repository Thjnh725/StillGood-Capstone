using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
namespace StillGood.Shipping.Api.Services;

// Signed calls to the marketplace API (webhook v2). The simulator keeps no truth of its own: it asks, then acts.
public sealed class MarketplaceClient(HttpClient http, IOptions<SimulatorOptions> options, ILogger<MarketplaceClient> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private SimulatorOptions Options => options.Value;

    private HttpRequestMessage Build(CarrierCredential carrier, HttpMethod method, string path, byte[] body, Guid eventId)
    {
        var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var request = new HttpRequestMessage(method, $"{Options.ApiBaseUrl.TrimEnd('/')}/api/shipping/carrier/{path}");
        if (method != HttpMethod.Get)
        {
            request.Content = new ByteArrayContent(body);
            request.Content.Headers.ContentType = new("application/json");
        }
        request.Headers.Add("X-Carrier-Code", carrier.Code);
        request.Headers.Add("X-Timestamp", ts.ToString());
        request.Headers.Add("X-Event-Id", eventId.ToString("D"));
        request.Headers.Add("X-Signature", Signing.Sign(carrier.Secret, ts, eventId, Signing.BodyHash(body)));
        return request;
    }

    public async Task<JsonElement?> Get(CarrierCredential carrier, string path, CancellationToken ct)
    {
        try
        {
            using var request = Build(carrier, HttpMethod.Get, path, [], Guid.NewGuid());
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("GET {Path} for {Carrier} -> {Status}", path, carrier.Code, (int)response.StatusCode);
                return null;
            }
            return await response.Content.ReadFromJsonAsync<JsonElement>(Json, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning("Marketplace API not reachable: {Message}", ex.Message);
            return null;
        }
    }

    public async Task<(int Status, string Body)> Event(CarrierCredential carrier, object payload, Guid eventId, CancellationToken ct)
    {
        try
        {
            var body = JsonSerializer.SerializeToUtf8Bytes(payload, Json);
            using var request = Build(carrier, HttpMethod.Post, "events", body, eventId);
            using var response = await http.SendAsync(request, ct);
            return ((int)response.StatusCode, await response.Content.ReadAsStringAsync(ct));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return (0, ex.Message);
        }
    }
}
