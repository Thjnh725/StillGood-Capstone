using Microsoft.Extensions.Caching.Memory;
using System.Text.Json;

namespace StillGood.Api.V2.Middleware;

// A bounded, process-local cache for anonymous public product lists only.
// Private endpoints, authentication responses and detail/purchase checks are never cached.
public sealed class PublicCatalogCache : IDisposable
{
    internal readonly MemoryCache Entries = new(new MemoryCacheOptions { SizeLimit = 256 });
    internal readonly SemaphoreSlim[] Gates = Enumerable.Range(0, 32).Select(_ => new SemaphoreSlim(1)).ToArray();
    internal long Generation;
    public void Invalidate() => Interlocked.Increment(ref Generation);
    public void Dispose() { Entries.Dispose(); foreach (var gate in Gates) gate.Dispose(); }
}

public sealed class PublicCatalogCacheMiddleware(RequestDelegate next)
{
    private sealed record Entry(byte[] Body, DateTimeOffset ExpiresAt);

    public async Task InvokeAsync(HttpContext context, PublicCatalogCache cache)
    {
        var request = context.Request;
        if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method)
            && !HttpMethods.IsOptions(request.Method))
        {
            // Invalidate both sides of a mutation so a concurrent list cannot refill
            // an entry from the pre-write generation. Also covers SQL-based write paths.
            cache.Invalidate();
            try { await next(context); }
            finally { cache.Invalidate(); }
            return;
        }
        if (!HttpMethods.IsGet(request.Method) || request.Path != "/api/products"
            || context.User.Identity?.IsAuthenticated == true || request.Headers.ContainsKey("Authorization")
            || request.QueryString.Value?.Length > 1024)
        {
            await next(context);
            return;
        }
        var generation = Interlocked.Read(ref cache.Generation);
        var key = $"{generation}:{request.Path}{request.QueryString}";
        var gate = cache.Gates[(int)((uint)StringComparer.Ordinal.GetHashCode(key) % (uint)cache.Gates.Length)];
        await gate.WaitAsync(context.RequestAborted);
        try
        {
            context.Response.Headers.CacheControl = "no-store";
            if (cache.Entries.TryGetValue(key, out Entry? entry) && entry!.ExpiresAt > DateTimeOffset.UtcNow)
            {
                context.Response.ContentType = "application/json; charset=utf-8";
                await context.Response.Body.WriteAsync(entry.Body, context.RequestAborted);
                return;
            }
            var startedAt = DateTimeOffset.UtcNow;
            var originalBody = context.Response.Body;
            using var buffer = new MemoryStream();
            context.Response.Body = buffer;
            try { await next(context); }
            finally { context.Response.Body = originalBody; }
            var body = buffer.ToArray();
            if (context.Response.StatusCode == 200 && body.Length <= 1_048_576
                && !context.Response.Headers.ContainsKey("Set-Cookie")
                && generation == Interlocked.Read(ref cache.Generation))
            {
                // Pricing changes with time: keep snapshots short and never extend
                // their lifetime past a displayed lot's expiry or rescue deadline.
                var expiresAt = startedAt.AddSeconds(10);
                try
                {
                    using var document = JsonDocument.Parse(body);
                    foreach (var item in document.RootElement.GetProperty("items").EnumerateArray())
                        if (item.TryGetProperty("bestLot", out var lot) && lot.ValueKind == JsonValueKind.Object
                            && lot.TryGetProperty("availableUntil", out var until)
                            && until.TryGetDateTimeOffset(out var boundary) && boundary < expiresAt)
                            expiresAt = boundary;
                    if (expiresAt > DateTimeOffset.UtcNow)
                        cache.Entries.Set(key, new Entry(body, expiresAt), new MemoryCacheEntryOptions
                        { AbsoluteExpiration = expiresAt, Size = 1 });
                }
                catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException)
                { /* Never cache an invalid payload. */ }
            }
            await originalBody.WriteAsync(body, context.RequestAborted);
        }
        finally { gate.Release(); }
    }
}
