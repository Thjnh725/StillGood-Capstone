using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace StillGood.Api.V2.Controllers;

[ApiController]
public sealed class DashboardAnalyticsController(IDashboardAnalyticsService analytics, IOwnershipService ownership) : ApiControllerBase
{
    [HttpGet("api/stores/{id:int}/analytics"), Authorize(Roles = "Seller")]
    public async Task<object> Seller(int id, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        [FromQuery] string? groupBy, CancellationToken ct)
    {
        await ownership.OwnedStore(id, Actor.Id, ct);
        return await analytics.Read(id, from, to, groupBy, ct);
    }

    [HttpGet("api/admin/analytics"), Authorize(Roles = "Staff,Admin")]
    public Task<object> Admin([FromQuery] DateOnly? from, [FromQuery] DateOnly? to,
        [FromQuery] string? groupBy, CancellationToken ct) => analytics.Read(null, from, to, groupBy, ct);
}
