namespace StillGood.Api.V2.Services.Notifications;

// Moves a completed order's held wallet balance to available once its
// complaint window has passed with no open complaint. See
// WalletService.ReleaseEligible and FINANCE_AND_DISPUTES_SPEC.md §3.3.
public sealed class WalletReleaseWorker(IServiceScopeFactory scopes, ILogger<WalletReleaseWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var wallet = scope.ServiceProvider.GetRequiredService<IWalletService>();
                await wallet.ReleaseEligible(DateTime.UtcNow, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Wallet release pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }
}
