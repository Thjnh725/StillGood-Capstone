using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/products")]
public sealed class ProductsController(IProductService service) : ApiControllerBase
{
    [HttpGet("units")]
    public object Units() => new { items = Domain.ProductUnits.All.Select(unit => new { value = unit, label = unit }) };
    [HttpGet]
    public async Task<object> Get([FromQuery] string? search, [FromQuery] int? categoryId, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default, [FromQuery] int? storeId = null, [FromQuery] string? sort = null, [FromQuery] decimal? minDiscount = null, [FromQuery] string? ids = null, [FromQuery] int? minDays = null, [FromQuery] int? maxDays = null, [FromQuery] string? expiryLevel = null) => await service.Get(Actor, search, categoryId, page, pageSize, ct, storeId, sort, minDiscount, ids, minDays, maxDays, expiryLevel);

    [HttpGet("{id:int}")]
    public async Task<object> Detail(int id, CancellationToken ct) => await service.Detail(Actor, id, ct);

    [HttpPost("batch-verify"), RequestSizeLimit(16384)]
    public Task<object> BatchVerify(ProductVerificationRequest r, CancellationToken ct) => service.BatchVerify(r.ProductIds, ct);

    [HttpGet("mine"), Authorize(Roles = "Seller")]
    public async Task<object> Mine([FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default, [FromQuery] int? storeId = null) => await service.Mine(Actor, page, pageSize, ct, storeId);

    [HttpPost, Authorize(Roles = "Seller")]
    public Task<SanPham> Create(ProductRequest r, CancellationToken ct) => service.SaveProduct(null, Actor.Id, r, ct);

    [HttpPut("{id:int}"), Authorize(Roles = "Seller")]
    public Task<SanPham> Update(int id, ProductRequest r, CancellationToken ct) => service.SaveProduct(id, Actor.Id, r, ct);

    [HttpPatch("{id:int}/status"), Authorize(Roles = "Seller")]
    public async Task<IActionResult> Status(int id, StatusRequest r, CancellationToken ct)
    {
        await service.Status(Actor, id, r, ct);
        return NoContent();
    }

}
