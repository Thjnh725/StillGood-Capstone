using Microsoft.Data.SqlClient;
namespace StillGood.Api.V2.Services.Implementations;

// Bounded retry for ONE failure only: SQL Server chose this transaction as a deadlock victim (error 1205) and rolled
// it back. Nothing else is retried: not business conflicts, not validation, not timeouts (-2), not other database errors,
// not cancellation. The caller supplies an attempt that opens a NEW transaction and re-reads everything it needs.
public static class DeadlockRetry
{
    public const int MaxAttempts = 3;     // the first try plus at most two retries

    // True when a SQL deadlock-victim error (1205) is anywhere in the exception chain (EF wraps it).
    public static bool IsDeadlock(Exception? exception)
    {
        for (var e = exception; e != null; e = e.InnerException)
            if (e is SqlException sql && (sql.Number == 1205 || sql.Errors.Cast<SqlError>().Any(x => x.Number == 1205)))
                return true;
        return false;
    }

    // Short, jittered pauses (about 50-100 ms, then 100-250 ms): enough for the winner to commit, never seconds.
    public static TimeSpan DefaultBackoff(int attemptJustFailed) =>
        TimeSpan.FromMilliseconds(attemptJustFailed == 1 ? Random.Shared.Next(50, 101) : Random.Shared.Next(100, 251));

    // Runs `attempt` up to maxAttempts times. `beforeRetry` runs before every retry (e.g. clear the change tracker).
    // After the last failed attempt the original deadlock exception is rethrown.
    public static async Task<T> Run<T>(Func<Task<T>> attempt, Action? beforeRetry, CancellationToken ct,
        Func<int, TimeSpan>? backoff = null, int maxAttempts = MaxAttempts)
    {
        for (var n = 1; ; n++)
        {
            try
            {
                return await attempt();
            }
            catch (Exception ex) when (IsDeadlock(ex) && n < maxAttempts && !ct.IsCancellationRequested)
            {
                beforeRetry?.Invoke();
                await Task.Delay((backoff ?? DefaultBackoff)(n), ct);
            }
        }
    }
}
