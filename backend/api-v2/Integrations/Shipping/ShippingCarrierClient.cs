using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using StillGood.Api.V2.Domain.Shipping;
namespace StillGood.Api.V2.Integrations.Shipping;

public sealed class ShippingCarrierClient(HttpClient http, IConfiguration configuration, ILogger<ShippingCarrierClient> logger) : IShippingCarrierClient
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task Register(CarrierShipmentRequest request, CancellationToken ct)
    {
        var baseUrl = configuration["Shipping:CarrierBaseUrl"];
        if (string.IsNullOrWhiteSpace(baseUrl)) return;
        try
        {
            using var response = await http.PostAsJsonAsync($"{baseUrl.TrimEnd('/')}/shipments", request, ct);
            if (!response.IsSuccessStatusCode)
                logger.LogWarning("Carrier rejected shipment {MaVanDon}: {Status}", request.MaVanDon, response.StatusCode);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not reach shipping carrier for {MaVanDon}.", request.MaVanDon);
        }
    }

    public Task<CarrierCallResult> RegisterSigned(string carrierCode, CarrierRegistration registration, CancellationToken ct) =>
        Send(carrierCode, HttpMethod.Post, "/shipments", registration, registration.MaVanDon, ct);

    public Task<CarrierCallResult> CancelSigned(string carrierCode, string maVanDon, CancellationToken ct) =>
        Send(carrierCode, HttpMethod.Post, $"/shipments/{Uri.EscapeDataString(maVanDon)}/cancel", new { maVanDon }, maVanDon, ct);

    private async Task<CarrierCallResult> Send(string carrierCode, HttpMethod method, string path, object payload, string maVanDon, CancellationToken ct)
    {
        var baseUrl = configuration["Shipping:CarrierBaseUrl"];
        var secret = configuration[$"Shipping:CarrierSecrets:{carrierCode}"];
        if (string.IsNullOrWhiteSpace(baseUrl))
            return new CarrierCallResult(false, "Shipping:CarrierBaseUrl chưa được cấu hình.");
        if (string.IsNullOrEmpty(secret))
            return new CarrierCallResult(false, $"Chưa cấu hình khoá bí mật cho đơn vị {carrierCode}.");
        try
        {
            var body = JsonSerializer.SerializeToUtf8Bytes(payload, Json);
            var ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            // Same event id on every retry of one outbox item: the carrier can recognise a repeat.
            var eventId = DeterministicGuid($"{path}|{maVanDon}");
            using var request = new HttpRequestMessage(method, $"{baseUrl.TrimEnd('/')}{path}") { Content = new ByteArrayContent(body) };
            request.Content.Headers.ContentType = new("application/json");
            request.Headers.Add("X-Carrier-Code", carrierCode);
            request.Headers.Add("X-Timestamp", ts.ToString());
            request.Headers.Add("X-Event-Id", eventId.ToString("D"));
            request.Headers.Add("X-Signature", WebhookSignature.Sign(secret, ts, eventId, WebhookSignature.BodyHash(body)));
            using var response = await http.SendAsync(request, ct);
            if (response.IsSuccessStatusCode)
                return new CarrierCallResult(true);
            logger.LogWarning("Carrier {Carrier} answered {Status} for {MaVanDon}.", carrierCode, (int)response.StatusCode, maVanDon);
            return new CarrierCallResult(false, $"Đơn vị vận chuyển trả về HTTP {(int)response.StatusCode}.");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not reach carrier {Carrier} for {MaVanDon}.", carrierCode, maVanDon);
            return new CarrierCallResult(false, "Không kết nối được đơn vị vận chuyển.");
        }
    }

    private static Guid DeterministicGuid(string text) => new(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(text))[..16]);
}
