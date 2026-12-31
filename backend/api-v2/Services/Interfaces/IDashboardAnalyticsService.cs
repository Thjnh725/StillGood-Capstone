namespace StillGood.Api.V2.Services.Interfaces;

public interface IDashboardAnalyticsService
{
    Task<object> Read(int? storeId, DateOnly? from, DateOnly? to, string? groupBy, CancellationToken ct);
}
