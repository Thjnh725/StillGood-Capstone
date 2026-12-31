namespace StillGood.Api.V2.Services.Interfaces;
public interface ISellerQueries
{
    Task<object> Search(RequestActor actor, int storeId, string? q, CancellationToken ct);
    Task<object> RecentOrders(RequestActor actor, int storeId, int page, CancellationToken ct);
    Task<object> Orders(RequestActor actor, int storeId, string status, string receive, string? search, int page, int pageSize, CancellationToken ct);
}
