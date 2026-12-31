namespace StillGood.Api.V2.Services.Notifications;

public sealed class InventoryExpiryWorker(IServiceScopeFactory scopes, IConfiguration config,
    ILogger<InventoryExpiryWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (!config.GetValue("Workers:InventoryExpiryEnabled", true)) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Clamp(
            config.GetValue("Workers:InventoryExpiryIntervalSeconds", 300), 5, 86400)));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IInventoryService>().ScanAll(stop);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "Inventory expiry scan failed; retrying on next tick.");
            }
        } while (await timer.WaitForNextTickAsync(stop));
    }
}
