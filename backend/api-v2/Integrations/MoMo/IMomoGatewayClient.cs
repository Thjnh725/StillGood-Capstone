using System.Text.Json;
namespace StillGood.Api.V2.Integrations.MoMo;

// What MoMo answered: the HTTP status and the JSON body when there was one (null when the body is empty or not JSON).
// A transport failure (timeout, connection reset, DNS) is NOT a result: the call throws, and the caller must treat the
// outcome as unknown, because MoMo may or may not have processed the request.
public sealed record MomoGatewayResult(int HttpStatus, JsonElement? Body);

public interface IMomoGatewayClient
{
    Task<MomoGatewayResult> CreatePayment(string endpoint, object payload, CancellationToken ct);
    // Asks MoMo about a payment by its orderId. Read-only: it never creates or changes anything at MoMo.
    Task<MomoGatewayResult> QueryPayment(string endpoint, object payload, CancellationToken ct);
}
