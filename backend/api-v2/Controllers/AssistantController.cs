using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace StillGood.Api.V2.Controllers;

// Static web deployments call this server endpoint; service credentials stay on the API.
[ApiController, Route("api/ai-chat"), Route("api/ai/chat"), EnableRateLimiting("assistant")]
public sealed class AssistantController(IHttpClientFactory clients, IConfiguration config) : ControllerBase
{
    [HttpPost, RequestSizeLimit(8192)]
    public async Task<IActionResult> Chat([FromBody] JsonElement body, CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        if (bool.TryParse(config["AI_SERVICE_ENABLED"], out var enabled) && !enabled)
            return StatusCode(503, new { message = "Trợ lý đang tạm ngừng hoạt động. Vui lòng thử lại sau." });
        var key = config["AiService:ApiKey"];
        if (string.IsNullOrWhiteSpace(key)) key = config["AI_SERVICE_API_KEY"];
        var baseUrl = config["AiService:BaseUrl"];
        if (string.IsNullOrWhiteSpace(baseUrl)) baseUrl = config["AI_SERVICE_URL"];
        if (string.IsNullOrWhiteSpace(key) || !Uri.TryCreate(baseUrl, UriKind.Absolute, out var service)
            || !string.IsNullOrEmpty(service.UserInfo) || !string.IsNullOrEmpty(service.Query) || !string.IsNullOrEmpty(service.Fragment)
            || !(service.Scheme == "https" || service.Scheme == "http" && service.IsLoopback))
            return StatusCode(503, new { message = "Trợ lý chưa được cấu hình. Vui lòng thử lại sau." });

        var input = Normalize(body);
        if (input == null) return UnprocessableEntity(new { message = "Câu hỏi hoặc bộ lọc không hợp lệ." });
        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(service, "/api/v1/chat"));
        request.Headers.Add("X-AI-Service-Key", key);
        request.Content = new StringContent(JsonSerializer.Serialize(input), Encoding.UTF8, "application/json");
        try
        {
            using var response = await clients.CreateClient("assistant").SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
            {
                Response.Headers.RetryAfter = Math.Clamp((int)(response.Headers.RetryAfter?.Delta?.TotalSeconds ?? 60), 1, 300).ToString();
                return StatusCode(429, new { message = "Trợ lý đang bận. Vui lòng thử lại sau." });
            }
            if (!response.IsSuccessStatusCode)
                return StatusCode((int)response.StatusCode is 422 or 503 ? (int)response.StatusCode : 502,
                    new { message = "Chưa kết nối được với trợ lý. Vui lòng thử lại sau." });
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            var result = json.RootElement;
            if (result.ValueKind != JsonValueKind.Object
                || !result.TryGetProperty("answer", out var answer) || answer.ValueKind != JsonValueKind.String
                || string.IsNullOrWhiteSpace(answer.GetString()) || answer.GetString()!.Length > 16000
                || !result.TryGetProperty("products", out var products) || products.ValueKind != JsonValueKind.Array || products.GetArrayLength() > 10)
                return StatusCode(502, new { message = "Phản hồi của trợ lý chưa hợp lệ. Vui lòng thử lại." });
            return Ok(new { answer = answer.GetString(), products = products.Clone() });
        }
        catch (Exception e) when (e is HttpRequestException or JsonException || e is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return StatusCode(502, new { message = "Chưa kết nối được với trợ lý. Vui lòng thử lại sau." });
        }
    }

    internal static Dictionary<string, object>? Normalize(JsonElement body)
    {
        if (body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("question", out var question) || question.ValueKind != JsonValueKind.String)
            return null;
        var text = question.GetString()!.Trim();
        if (text.Length is 0 or > 1000) return null;
        var input = new Dictionary<string, object> { ["question"] = text };
        foreach (var name in new[] { "max_price", "store_id", "expires_within_days", "radius_km" })
        {
            if (!body.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null) continue;
            if (value.ValueKind != JsonValueKind.Number || !value.TryGetDouble(out var number) || !double.IsFinite(number) || number < 0) return null;
            if (name is "store_id" or "expires_within_days" && (number < 1 || number != Math.Truncate(number))) return null;
            if (name == "expires_within_days" && number > 365 || name == "radius_km" && (number <= 0 || number > 50)) return null;
            input[name] = number;
        }
        if (body.TryGetProperty("discounted_only", out var discount) && discount.ValueKind != JsonValueKind.Null)
        {
            if (discount.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return null;
            input["discounted_only"] = discount.GetBoolean();
        }
        if (body.TryGetProperty("user_location", out var location) && location.ValueKind != JsonValueKind.Null)
        {
            if (location.ValueKind != JsonValueKind.Object
                || !location.TryGetProperty("latitude", out var lat) || lat.ValueKind != JsonValueKind.Number || !lat.TryGetDouble(out var latitude) || !double.IsFinite(latitude) || Math.Abs(latitude) > 90
                || !location.TryGetProperty("longitude", out var lon) || lon.ValueKind != JsonValueKind.Number || !lon.TryGetDouble(out var longitude) || !double.IsFinite(longitude) || Math.Abs(longitude) > 180) return null;
            input["user_location"] = new { latitude, longitude };
        }
        return input;
    }
}
