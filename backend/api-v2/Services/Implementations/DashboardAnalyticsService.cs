namespace StillGood.Api.V2.Services.Implementations;

public sealed class DashboardAnalyticsService(V2DbContext db) : IDashboardAnalyticsService
{
    public Task<object> Read(int? storeId, DateOnly? from, DateOnly? to, string? groupBy, CancellationToken ct)
        => DashboardAnalytics.Read(db, storeId, from, to, groupBy, ct);
}
