using StillGood.Configuration;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Domain;
using StillGood.Api.V2.Extensions;
using StillGood.Api.V2.Hubs;
using StillGood.Api.V2.Integrations.AzureStorage;
using StillGood.Api.V2.Middleware;
using StillGood.Api.V2.Options;
using StillGood.Api.V2.Services.Implementations;
using StillGood.Api.V2.Services.Interfaces;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.json"), optional: true)
    .AddJsonFile(Path.Combine(AppContext.BaseDirectory, $"appsettings.{builder.Environment.EnvironmentName}.json"), optional: true);
var secretsPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Microsoft", "UserSecrets", "StillGood.Api.V2.Local", "secrets.json");
if (builder.Environment.IsDevelopment())
{
    if (File.Exists(secretsPath)) builder.Configuration.AddJsonFile(secretsPath, optional: true, reloadOnChange: true);
    builder.Configuration.AddUserSecrets("StillGood.Api.V2.Local");
}
builder.Configuration.AddLocalDotEnv(Path.Combine(builder.Environment.ContentRootPath, ".env"))
    .AddLocalDotEnv(Path.Combine(builder.Environment.ContentRootPath, $".env.{builder.Environment.EnvironmentName}"))
    .AddEnvironmentVariables().AddCommandLine(args);
// SignalR sends the JWT as ?access_token= on hub requests, and the per-request
// log would print the full URL — keep request lines out of the logs.
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Warning);

builder.Services.AddControllers();
builder.Services.AddHttpClient("assistant", client => client.Timeout = TimeSpan.FromSeconds(90))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddSingleton<PublicCatalogCache>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, ct) =>
    {
        var assistant = context.HttpContext.Request.Path.StartsWithSegments("/api/ai-chat");
        if (assistant) context.HttpContext.Response.Headers.RetryAfter = "60";
        await context.HttpContext.Response.WriteAsJsonAsync(new { message = assistant
            ? "Trợ lý đang nhận nhiều câu hỏi. Vui lòng thử lại sau một phút."
            : "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút." }, ct);
    };
    options.AddPolicy("password-reset", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 5, Window = TimeSpan.FromMinutes(15), QueueLimit = 0 }));
    options.AddPolicy("assistant", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
builder.Services.AddSignalR();
var sqlConnection = AzureStorageSettings.SqlConnection(builder.Configuration, builder.Environment);
builder.Services.AddDbContext<V2DbContext>(options => options.UseSqlServer(sqlConnection));
builder.Services.AddMarketplaceServices();
builder.Services.AddScoped<AuthSessionService>();
builder.Services.AddScoped<ISellerQueries, SellerQueries>();
builder.Services.AddScoped<IAuthSessionService>(provider => provider.GetRequiredService<AuthSessionService>());
builder.Services.AddScoped<IAzureStorageService, AzureStorageService>();
builder.Services.AddHttpContextAccessor();
var workersEnabled = builder.Configuration.GetValue<bool?>("BackgroundWorkers:Enabled") ?? true;
if (workersEnabled)
{
    builder.Services.AddMarketplaceWorkers();
}

// Developer machines without cloud storage keep uploads on local disk (never outside Development).
var useLocalUploads = builder.Environment.IsDevelopment() && string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("AzureStorage"));
FeedbackRules.AllowLocalHttpUploads = builder.Environment.IsDevelopment();
if (useLocalUploads)
{
    builder.Services.AddScoped<IAzureImageStorage, LocalImageStorage>();
    builder.Services.AddSingleton<IProofStorage, LocalProofStorage>();
}
else
{
    // Validate settings only. No Azure requests at startup.
    var container = AzureStorageSettings.Create(builder.Configuration);
    _ = AzureStorageSettings.BaseUrl(builder.Configuration, builder.Environment);
    builder.Services.AddSingleton(container);
    builder.Services.AddScoped<IAzureImageStorage, AzureImageStorage>();
    builder.Services.AddSingleton<IProofStorage, AzureProofStorage>();
}
builder.Services.AddMarketplaceAuthentication(builder.Configuration);
builder.Services.AddMarketplaceOpenApi();
var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:5173", "http://localhost:3000"];
if (builder.Environment.IsDevelopment())
    corsOrigins = corsOrigins.Concat(["http://localhost:5174", "http://127.0.0.1:5174"]).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(corsOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

// Validate system-owned rollout/policies before accepting requests; no default enforcement.
builder.Services.AddSingleton(StillGood.Api.V2.Domain.Shipping.ApprovedFulfillmentPolicies.Read(builder.Configuration));
var app = builder.Build();
// Schema changes require explicit opt-in, including local Development startup.
if (app.Environment.IsDevelopment() && app.Configuration.GetValue<bool>("Database:ApplyDevelopmentMigrations"))
{
    using var scope = app.Services.CreateScope();
    var schema = Path.Combine(app.Environment.ContentRootPath, "migrations", "20261113_auth_sessions.sql");
    await scope.ServiceProvider.GetRequiredService<V2DbContext>().Database.ExecuteSqlRawAsync(await File.ReadAllTextAsync(schema));
}

// Safety switches that exist only for the carrier simulator must never be on outside Development.
if (!app.Environment.IsDevelopment() && app.Configuration.GetValue<bool>("ShippingSimulation:AllowProofBypass"))
    throw new InvalidOperationException("ShippingSimulation:AllowProofBypass must not be enabled outside Development.");

// Production safety verification: NEVER silently fall back to local disk storage in production.
if (!app.Environment.IsDevelopment())
{
    var proofStorage = app.Services.GetRequiredService<IProofStorage>();
    if (proofStorage.Provider != "AZURE")
        throw new InvalidOperationException($"Production requires AZURE proof storage, but found '{proofStorage.Provider}'. Local disk storage is forbidden outside Development.");

    var imageStorage = app.Services.GetRequiredService<IAzureImageStorage>();
    if (imageStorage.Provider != "AZURE")
        throw new InvalidOperationException($"Production requires AZURE image storage, but found '{imageStorage.Provider}'. Local uploads are forbidden outside Development.");
}

app.UseMiddleware<ExceptionMiddleware>();
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(options => options.SwaggerEndpoint("/swagger/v2/swagger.json", "V2"));
}
else
    app.UseHttpsRedirection();
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<PublicCatalogCacheMiddleware>();
app.MapControllers();
app.MapHub<ChatHub>("/hubs/chat");
app.MapHub<NotificationHub>("/hubs/notifications");
app.MapGet("/health", () => new { status = "ok", schema = "V2", uploadProtocol = "scoped-sas-private-documents-v1", commit = app.Configuration["BUILD_COMMIT"] ?? app.Configuration["RENDER_GIT_COMMIT"] });
app.Run();
