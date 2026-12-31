namespace StillGood.Api.V2.Services.Interfaces;

public interface IStoreService
{
    Task<object> Get(RequestActor actor, CancellationToken ct);
    Task<object> PublicDetail(int id, CancellationToken ct);
    Task<object> PublicProducts(int id, string? search, int? categoryId, int page, int pageSize, CancellationToken ct);
    Task<object> Mine(RequestActor actor, CancellationToken ct);
    Task<CuaHang> Create(RequestActor actor, StoreRequest r, CancellationToken ct);
    Task<CuaHang> Update(RequestActor actor, int id, StoreRequest r, CancellationToken ct);
    Task<object> Dashboard(RequestActor actor, int id, CancellationToken ct);
    Task<object> Revenue(RequestActor actor, int id, DateTime from, DateTime to, CancellationToken ct);
    Task<object> ProductStats(RequestActor actor, int id, DateTime from, DateTime to, CancellationToken ct);
}

