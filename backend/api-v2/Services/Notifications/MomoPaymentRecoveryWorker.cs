namespace StillGood.Api.V2.Services.Notifications;

// Safe-mode recovery for MoMo payments whose Create lease ran out without a PayUrl (the API stopped, MoMo's answer was lost,
// or the save failed). It only ASKS MoMo and records when it asked (see MoMoPaymentService.ReconcileStaleInitiations): it never
// marks a payment paid (only a verified IPN may), never calls Create again, never creates new ids and never touches orders,
// stock, vouchers or money. The buyer, not this worker, restarts a stalled payment by pressing pay again, which re-uses the
// same ids. Expiry after Payments:MomoPendingMinutes stays with HandleStalePayments.
public sealed class MomoPaymentRecoveryWorker(IServiceScopeFactory scopes, ILogger<MomoPaymentRecoveryWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await RunOnce(stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "MoMo recovery pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }

    public async Task<int> RunOnce(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IMoMoPaymentService>().ReconcileStaleInitiations(DateTime.UtcNow, ct);
    }
}
