using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
namespace StillGood.Api.V2.Integrations.PayOS;

public sealed class PayosSettings(IConfiguration config)
{
    public string Read(string key) => config[$"PayOS:{key}"] ?? config[key switch
    {
        "ClientId" => "PAYOS_CLIENT_ID", "ApiKey" => "PAYOS_API_KEY", "ChecksumKey" => "PAYOS_CHECKSUM_KEY",
        "ReturnUrl" => "PAYOS_RETURN_URL", "CancelUrl" => "PAYOS_CANCEL_URL", _ => "PAYOS_ENABLED"
    }] ?? "";
    public bool Enabled => Read("Enabled") is "true" or "1" or "True" && new[] { "ClientId", "ApiKey", "ChecksumKey" }.All(k => !string.IsNullOrWhiteSpace(Read(k)));
    public void RequireConfigured() => Guard.Require(Enabled, "Thanh toán payOS chưa được cấu hình.", 503);
}

public static class PayosSignatures
{
    private static readonly JsonSerializerOptions JsonOptions = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    public static string Sign(JsonElement data, string key)
    {
        var canonical = string.Join("&", data.EnumerateObject().OrderBy(p => p.Name, StringComparer.Ordinal).Select(p => p.Name + "=" + Value(p.Value)));
        return Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(canonical))).ToLowerInvariant();
    }
    private static string Value(JsonElement v) => v.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined => "",
        JsonValueKind.String => v.GetString() is "null" or "undefined" ? "" : v.GetString()!,
        JsonValueKind.True => "true", JsonValueKind.False => "false",
        JsonValueKind.Array => JsonSerializer.Serialize(v.EnumerateArray().Select(Normalize).ToArray(), JsonOptions),
        _ => v.GetRawText()
    };
    private static object? Normalize(JsonElement v) => v.ValueKind == JsonValueKind.Object
        ? v.EnumerateObject().OrderBy(p => p.Name, StringComparer.Ordinal).ToDictionary(p => p.Name, p => Normalize(p.Value))
        : v.ValueKind == JsonValueKind.Array ? v.EnumerateArray().Select(Normalize).ToArray() : (object)v;
    public static bool Verify(JsonElement data, string? signature, string key)
    {
        if (data.ValueKind != JsonValueKind.Object || string.IsNullOrWhiteSpace(key) || signature?.Length != 64) return false;
        try { return CryptographicOperations.FixedTimeEquals(Convert.FromHexString(Sign(data, key)), Convert.FromHexString(signature)); }
        catch (FormatException) { return false; }
    }
}

public interface IPayosGateway
{
    Task<JsonElement> Create(long code, long amount, string returnUrl, string cancelUrl, DateTime expires, CancellationToken ct);
    Task<JsonElement> Get(long code, CancellationToken ct);
}

public sealed class PayosGateway(HttpClient http, PayosSettings settings) : IPayosGateway
{
    private const string Endpoint = "https://api-merchant.payos.vn/v2/payment-requests";
    public async Task<JsonElement> Create(long code, long amount, string returnUrl, string cancelUrl, DateTime expires, CancellationToken ct)
    {
        var fields = new { amount, cancelUrl, description = "SG" + code.ToString()[^7..], orderCode = code, returnUrl };
        var signature = PayosSignatures.Sign(JsonSerializer.SerializeToElement(fields), settings.Read("ChecksumKey"));
        return await Send(HttpMethod.Post, Endpoint, new { fields.amount, fields.cancelUrl, fields.description, fields.orderCode, fields.returnUrl, signature, expiredAt = new DateTimeOffset(DateTime.SpecifyKind(expires, DateTimeKind.Utc)).ToUnixTimeSeconds() }, ct);
    }
    public Task<JsonElement> Get(long code, CancellationToken ct) => Send(HttpMethod.Get, Endpoint + "/" + code, null, ct);
    private async Task<JsonElement> Send(HttpMethod method, string url, object? payload, CancellationToken ct)
    {
        settings.RequireConfigured();
        using var req = new HttpRequestMessage(method, url);
        req.Headers.Add("x-client-id", settings.Read("ClientId"));
        req.Headers.Add("x-api-key", settings.Read("ApiKey"));
        if (payload != null) req.Content = JsonContent.Create(payload);
        try
        {
            using var response = await http.SendAsync(req, ct);
            Guard.Require(response.IsSuccessStatusCode, "Không kết nối được payOS. Hãy thử lại cùng đơn hàng.", 502);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            Guard.Require(body.TryGetProperty("code", out var c) && c.GetString() == "00" && body.TryGetProperty("data", out _), "payOS chưa xác nhận yêu cầu.", 502);
            var data = body.GetProperty("data");
            Guard.Require(body.TryGetProperty("signature", out var s) && PayosSignatures.Verify(data, s.GetString(), settings.Read("ChecksumKey")), "Chữ ký phản hồi payOS không hợp lệ.", 502);
            return data.Clone();
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        { throw new ApiException(502, "Chưa xác nhận được kết quả payOS. Hãy thử lại cùng đơn hàng."); }
    }
}
