using System.Net.Http.Json;
using System.Text.Json;
namespace StillGood.Api.V2.Integrations.MoMo;

public sealed class MomoGatewayClient(HttpClient http) : IMomoGatewayClient
{
    public Task<MomoGatewayResult> CreatePayment(string endpoint, object payload, CancellationToken ct) => Post(endpoint, payload, ct);

    public Task<MomoGatewayResult> QueryPayment(string endpoint, object payload, CancellationToken ct) => Post(endpoint, payload, ct);

    // MoMo reports most business outcomes (rejected, duplicate, still processing) with a JSON body and a non-2xx status,
    // so the body is returned whatever the status is and the caller decides what it means.
    private async Task<MomoGatewayResult> Post(string endpoint, object payload, CancellationToken ct)
    {
        using var response = await http.PostAsJsonAsync(endpoint, payload, ct);
        var body = await response.Content.ReadAsStringAsync(ct);
        try
        {
            using var document = JsonDocument.Parse(body);
            return new MomoGatewayResult((int)response.StatusCode, document.RootElement.Clone());
        }
        catch (JsonException)
        {
            return new MomoGatewayResult((int)response.StatusCode, null);
        }
    }
}
