using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/stores")]
public sealed class StoresController(IStoreService service, IReviewService reviews) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get(CancellationToken ct) => await service.Get(Actor, ct);

    [HttpGet("{id:int}")]
    public Task<object> PublicDetail(int id, CancellationToken ct) => service.PublicDetail(id, ct);

    [HttpGet("{id:int}/products")]
    public Task<object> PublicProducts(int id, [FromQuery] string? search, [FromQuery] int? categoryId,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
        => service.PublicProducts(id, search, categoryId, page, pageSize, ct);

    [HttpGet("mine"), Authorize(Roles = "Seller")]
    public async Task<object> Mine(CancellationToken ct) => await service.Mine(Actor, ct);

    [HttpPost, Authorize(Roles = "Seller")]
    public Task<CuaHang> Create(StoreRequest r, CancellationToken ct) => service.Create(Actor, r, ct);

    [HttpPut("{id:int}"), Authorize(Roles = "Seller")]
    public Task<CuaHang> Update(int id, StoreRequest r, CancellationToken ct) => service.Update(Actor, id, r, ct);

    [HttpGet("{id:int}/dashboard"), Authorize(Roles = "Seller")]
    public async Task<object> Dashboard(int id, CancellationToken ct) => await service.Dashboard(Actor, id, ct);

    [HttpGet("{id:int}/revenue"), Authorize(Roles = "Seller")]
    public async Task<object> Revenue(int id, [FromQuery] DateTime from, [FromQuery] DateTime to, CancellationToken ct) => await service.Revenue(Actor, id, from, to, ct);

    [HttpGet("{id:int}/product-stats"), Authorize(Roles = "Seller")]
    public async Task<object> ProductStats(int id, [FromQuery] DateTime from, [FromQuery] DateTime to, CancellationToken ct) => await service.ProductStats(Actor, id, from, to, ct);

    [HttpGet("{id:int}/reviews"), Authorize(Roles = "Seller")]
    public async Task<object> Reviews(int id, [FromQuery] byte? stars, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default) => await reviews.ForStore(Actor, id, stars, page, pageSize, ct);

    [HttpGet("{id:int}/review-products"), Authorize(Roles = "Seller")]
    public Task<object> ReviewProducts(int id, [FromQuery] string? search, [FromQuery] string sort = "most",
        [FromQuery] int page = 1, [FromQuery] int pageSize = 10, CancellationToken ct = default)
        => reviews.StoreProducts(Actor, id, search, sort, page, pageSize, ct);

    [HttpGet("{id:int}/review-products/{productId:int}"), Authorize(Roles = "Seller")]
    public Task<object> ProductReviews(int id, int productId, [FromQuery] byte? stars, [FromQuery] bool hasMedia = false,
        [FromQuery] string sort = "newest", [FromQuery] int page = 1, [FromQuery] int pageSize = 10, CancellationToken ct = default)
        => reviews.StoreProductReviews(Actor, id, productId, stars, hasMedia, sort, page, pageSize, ct);

}

