namespace StillGood.Api.V2.Services.Interfaces;

public interface IProductService
{
    Task<SanPham> SaveProduct(int? id, int sellerId, ProductRequest r, CancellationToken ct);
    Task<object> Get(RequestActor actor, string? search, int? categoryId, int page = 1, int pageSize = 20, CancellationToken ct = default, int? storeId = null, string? sort = null, decimal? minDiscount = null, string? ids = null, int? minDays = null, int? maxDays = null, string? expiryLevel = null);
    Task<object> Detail(RequestActor actor, int id, CancellationToken ct);
    Task<object> BatchVerify(string[] productIds, CancellationToken ct);
    Task<object> Mine(RequestActor actor, int page = 1, int pageSize = 50, CancellationToken ct = default, int? storeId = null);
    Task Status(RequestActor actor, int id, StatusRequest r, CancellationToken ct);
}
