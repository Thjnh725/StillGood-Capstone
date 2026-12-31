namespace StillGood.Api.V2.Services.Notifications;

// Enforces the complaint deadlines: a buyer who never supplies the evidence asked for has the complaint closed,
// and a seller who does not answer in time no longer holds up the staff decision. See ComplaintService.ProcessDeadlines.
public sealed class ComplaintDeadlineWorker(IServiceScopeFactory scopes, ILogger<ComplaintDeadlineWorker> logger) : BackgroundService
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
                var complaints = scope.ServiceProvider.GetRequiredService<IComplaintService>();
                await complaints.ProcessDeadlines(DateTime.UtcNow, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Complaint deadline pass failed.");
            }
        }
        while (await timer.WaitForNextTickAsync(stop));
    }
}
