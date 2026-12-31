using StillGood.Configuration;
using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StillGood.Shipping.Api.Services;

// StillGood carrier simulator + shipper portal (port 5100).
//  * It pretends to be the carrier companies (GHN, GHTK): the marketplace tells it about parcels that are ready and
//    parcels that were cancelled, with signed requests.
//  * In AUTO mode it plays the delivery people through the marketplace's own signed API; in MANUAL mode it does nothing.
//  * It serves the Shipper Portal (static, mobile-first): real people sign in with their own shipper account and every
//    action goes straight to the marketplace API with their own token.
// It holds no authoritative state: what a parcel is, and what may happen to it, lives only in the marketplace.
var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.json"), optional: true)
    .AddJsonFile(Path.Combine(AppContext.BaseDirectory, $"appsettings.{builder.Environment.EnvironmentName}.json"), optional: true)
    .AddLocalDotEnv(Path.Combine(builder.Environment.ContentRootPath, ".env"))
    .AddLocalDotEnv(Path.Combine(builder.Environment.ContentRootPath, $".env.{builder.Environment.EnvironmentName}"))
    .AddEnvironmentVariables().AddCommandLine(args);
if (string.IsNullOrWhiteSpace(builder.Configuration["ASPNETCORE_URLS"]) && string.IsNullOrWhiteSpace(builder.Configuration["urls"]))
    builder.WebHost.UseUrls("http://localhost:5100");

builder.Services.Configure<SimulatorOptions>(builder.Configuration.GetSection("ShippingSimulation"));
builder.Services.AddSingleton<ActivityLog>();
builder.Services.AddHttpClient<MarketplaceClient>(c => c.Timeout = TimeSpan.FromSeconds(15));
builder.Services.AddHostedService<AutoDriver>();

var app = builder.Build();
var opts = app.Services.GetRequiredService<IOptions<SimulatorOptions>>().Value;
if (opts.IsAuto && !app.Environment.IsDevelopment())
    throw new InvalidOperationException("ShippingSimulation:Mode=AUTO is only allowed in Development.");

// Parcels the marketplace announced (a cache for the ops view only, never consulted for decisions).
var announced = new ConcurrentDictionary<string, DateTime>();
var cancelled = new ConcurrentDictionary<string, DateTime>();

// Verifies a request that comes FROM the marketplace API, signed with this carrier's secret.
async Task<(bool Ok, string? Error, byte[] Body)> Verify(HttpRequest request)
{
    var code = request.Headers["X-Carrier-Code"].ToString();
    var secret = opts.Carriers.FirstOrDefault(c => c.Code == code)?.Secret;
    using var ms = new MemoryStream();
    await request.Body.CopyToAsync(ms);
    var body = ms.ToArray();
    if (secret == null || !long.TryParse(request.Headers["X-Timestamp"], out var ts) || !Guid.TryParse(request.Headers["X-Event-Id"], out var eventId))
        return (false, "unknown carrier or missing headers", body);
    if ((DateTime.UtcNow - DateTimeOffset.FromUnixTimeSeconds(ts).UtcDateTime).Duration() > Signing.MaxSkew)
        return (false, "stale", body);
    return Signing.Matches(Signing.Sign(secret, ts, eventId, Signing.BodyHash(body)), request.Headers["X-Signature"])
        ? (true, null, body) : (false, "bad signature", body);
}

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/health", () => new { status = "ok", service = "stillgood-carrier-simulator", mode = opts.Mode });

app.MapGet("/config.json", () => new { apiBase = opts.ApiBaseUrl.TrimEnd('/') });

app.MapGet("/simulator", (ActivityLog log) => new
{
    mode = opts.Mode, apiBaseUrl = opts.ApiBaseUrl, stepDelaySeconds = opts.StepDelaySeconds, failureRate = opts.FailureRate,
    carriers = opts.Carriers.Select(c => c.Code), announced = announced.Count, cancelled = cancelled.Count, recent = log.Recent,
});

app.MapPost("/shipments", async (HttpRequest request, ActivityLog log) =>
{
    var (ok, error, body) = await Verify(request);
    if (!ok) return Results.Json(new { error }, statusCode: 401);
    var code = JsonDocument.Parse(body).RootElement.TryGetProperty("maVanDon", out var c) ? c.GetString() : null;
    if (string.IsNullOrWhiteSpace(code)) return Results.BadRequest(new { error = "maVanDon is required." });
    if (announced.TryAdd(code, DateTime.UtcNow))
        log.Add($"{request.Headers["X-Carrier-Code"]} registered {code}");
    return Results.Accepted(value: new { maVanDon = code });
});

app.MapPost("/shipments/{code}/cancel", async (string code, HttpRequest request, ActivityLog log) =>
{
    var (ok, error, _) = await Verify(request);
    if (!ok) return Results.Json(new { error }, statusCode: 401);
    if (cancelled.TryAdd(code, DateTime.UtcNow))
        log.Add($"{request.Headers["X-Carrier-Code"]} cancelled {code}");
    return Results.Ok(new { maVanDon = code });
});

app.Run();
