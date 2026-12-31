using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/categories")]
public sealed class CategoriesController(ICategoryService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get(CancellationToken ct, [FromQuery] bool includeInactive = false, [FromQuery] bool includeStoreCategories = false) => await service.Get(Actor, ct, includeInactive, includeStoreCategories);

    [HttpPost, Authorize(Roles = "Admin,Seller")]
    public async Task<DanhMuc> Create(CategoryRequest r, CancellationToken ct) => await service.Create(Actor, r, ct);

    [HttpPut("{id:int}"), Authorize(Roles = "Admin,Seller")]
    public async Task<IActionResult> Update(int id, CategoryRequest r, CancellationToken ct)
    {
        await service.Update(Actor, id, r, ct);
        return NoContent();
    }

    [HttpDelete("{id:int}"), Authorize(Roles = "Admin,Seller")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await service.Delete(Actor, id, ct);
        return NoContent();
    }

}

