using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Seller"), Route("api/seller/search")]
public sealed class SellerSearchController(ISellerQueries service) : ApiControllerBase
{
    [HttpGet]
    public Task<object> Search([FromQuery] int storeId, [FromQuery] string? q, CancellationToken ct) => service.Search(Actor, storeId, q, ct);
}
