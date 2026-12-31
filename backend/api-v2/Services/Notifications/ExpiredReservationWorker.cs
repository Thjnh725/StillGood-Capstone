namespace StillGood.Api.V2.Services.Notifications;

// Catches orders whose reserved lot expired before the seller got to confirm/prepare/ship it.
// Unpaid orders are auto-cancelled (the only outcome a seller could choose anyway); paid orders
// are left alone and both sides are alerted, since refunding needs the staff-reviewed workflow.
// See IOrderService.HandleExpiredReservations.
public sealed class ExpiredReservationWorker(IServiceScopeFactory scopes, IConfiguration config, ILogger<ExpiredReservationWorker> logger) : BackgroundService
{
    // Runs once at startup and then every Interval for as long as the host lives (not only at startup).
    // Workers:ExpiredReservationIntervalSeconds exists so the cadence can be tightened in tests; default 15 min.
    private TimeSpan Interval => TimeSpan.FromSeconds(Math.Max(5, config.GetValue<int?>("Workers:ExpiredReservationIntervalSeconds") ?? 900));

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        using var timer = new PeriodicTimer(Interval);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var orders = scope.ServiceProvider.GetRequiredService<IOrderService>();
                await orders.HandleExpiredReservations(DateTime.UtcNow, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Expired reservation pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }
}
