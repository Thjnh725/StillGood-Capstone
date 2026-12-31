using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Seller"), Route("api/seller/recent-orders")]
public sealed class SellerOrdersController(ISellerQueries service) : ApiControllerBase
{
    [HttpGet]
    public Task<object> Get([FromQuery] int storeId, [FromQuery] int page = 1, CancellationToken ct = default) => service.RecentOrders(Actor, storeId, page, ct);

    [HttpGet("/api/seller/orders")]
    public Task<object> Orders([FromQuery] int storeId, [FromQuery] string status = "all", [FromQuery] string receive = "ALL",
        [FromQuery] string? search = null, [FromQuery] int page = 1, [FromQuery] int pageSize = 10, CancellationToken ct = default)
        => service.Orders(Actor, storeId, status, receive, search, page, pageSize, ct);
}
