using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Controllers;

internal static class AssistantProxyTests
{
    private sealed class Factory(Func<HttpRequestMessage, Task<HttpResponseMessage>> send) : HttpMessageHandler, IHttpClientFactory
    {
        public int Calls;
        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) { Calls++; return send(request); }
    }
    private static AssistantController Controller(Factory factory, string? key = "server-secret", string url = "http://127.0.0.1:8000") =>
        new(factory, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["AiService:BaseUrl"] = url, ["AiService:ApiKey"] = key }).Build())
        { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
    private static JsonElement Body(string json) => JsonSerializer.Deserialize<JsonElement>(json);
    private static int Status(IActionResult result) => ((ObjectResult)result).StatusCode ?? 200;

    public static async Task Run()
    {
        using var factory = new Factory(async request => {
            if (request.RequestUri!.ToString() != "http://127.0.0.1:8000/api/v1/chat"
                || request.Headers.GetValues("X-AI-Service-Key").Single() != "server-secret") throw new Exception("Wrong target or key");
            var input = Body(await request.Content!.ReadAsStringAsync());
            if (input.GetProperty("question").GetString() != "help" || input.TryGetProperty("admin_key", out _)) throw new Exception("Input was not normalized");
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"answer\":\"Xin chào\",\"products\":[],\"private_key\":\"hidden\"}", Encoding.UTF8, "application/json") };
        });
        var controller = Controller(factory);
        var result = await controller.Chat(Body("{\"question\":\" help \",\"admin_key\":\"ignored\"}"), default);
        if (Status(result) != 200 || JsonSerializer.Serialize(((ObjectResult)result).Value).Contains("hidden")
            || controller.Response.Headers.CacheControl != "no-store") throw new Exception("Invalid response sanitization");
        foreach (var json in new[] { "{}", "[]", "{\"question\":\" \"}", "{\"question\":\"help\",\"store_id\":\"bad\"}",
            "{\"question\":\"help\",\"max_price\":-1}", "{\"question\":\"help\",\"store_id\":1.2}",
            "{\"question\":\"help\",\"expires_within_days\":366}", "{\"question\":\"help\",\"radius_km\":51}",
            "{\"question\":\"help\",\"user_location\":{\"latitude\":91,\"longitude\":0}}" })
            if (Status(await controller.Chat(Body(json), default)) != 422) throw new Exception("Invalid input accepted");
        if (factory.Calls != 1) throw new Exception("Invalid request reached upstream");
        var legacy = new AssistantController(factory, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["AI_SERVICE_URL"] = "http://127.0.0.1:8000", ["AI_SERVICE_API_KEY"] = "server-secret", ["AI_SERVICE_ENABLED"] = "true" }).Build())
            { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        if (Status(await legacy.Chat(Body("{\"question\":\"help\"}"), default)) != 200)
            throw new Exception("Existing PHP Azure AI settings must work without renaming secrets");
        foreach (var c in new[] { Controller(factory, ""), Controller(factory, url: "http://public.example"), Controller(factory, url: "https://user:password@example.com") })
            if (Status(await c.Chat(Body("{\"question\":\"help\"}"), default)) != 503) throw new Exception("Unsafe configuration accepted");
        foreach (var status in new[] { HttpStatusCode.Unauthorized, HttpStatusCode.InternalServerError, HttpStatusCode.Redirect, HttpStatusCode.ServiceUnavailable, HttpStatusCode.UnprocessableEntity, HttpStatusCode.TooManyRequests })
        {
            using var errors = new Factory(_ => Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent("server-secret") }));
            var errorResult = await Controller(errors).Chat(Body("{\"question\":\"help\"}"), default);
            var expected = (int)status is 422 or 429 or 503 ? (int)status : 502;
            if (Status(errorResult) != expected || JsonSerializer.Serialize(((ObjectResult)errorResult).Value).Contains("server-secret"))
                throw new Exception("Upstream error leaked or incorrectly mapped");
        }
        using var malformed = new Factory(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>fallback</html>") }));
        if (Status(await Controller(malformed).Chat(Body("{\"question\":\"help\"}"), default)) != 502) throw new Exception("HTML accepted as AI answer");
        Console.WriteLine("PASS assistant proxy forwarding, validation, secret isolation, error mapping and HTML rejection (no external calls)");
    }
}
