namespace StillGood.Api.V2.Services.Notifications;

// Reactivates a temporarily-locked store once its KhoaDen has passed. See
// IViolationService.AutoUnlockExpired and FINANCE_AND_DISPUTES_SPEC.md §5.3
// ("Khóa là thao tác có thời hạn tự động mở").
public sealed class StoreAutoUnlockWorker(IServiceScopeFactory scopes, ILogger<StoreAutoUnlockWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(10);

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var violations = scope.ServiceProvider.GetRequiredService<IViolationService>();
                await violations.AutoUnlockExpired(DateTime.UtcNow, stop);
                await violations.AutoEvaluate(DateTime.UtcNow, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Store auto-unlock pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }
}
