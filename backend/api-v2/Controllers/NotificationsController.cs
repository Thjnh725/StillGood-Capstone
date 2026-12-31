using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Buyer,Seller"), Route("api/notifications")]
public sealed class NotificationsController(INotificationService service) : ApiControllerBase
{
    [HttpGet("overview")]
    public Task<object> Overview(CancellationToken ct) => service.Overview(Actor, ct);

    [HttpGet("categories/{category}")]
    public Task<object> History(string category, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
        => service.History(Actor, category, page, pageSize, ct);

    [HttpPost("categories/{category}/read-all")]
    public async Task<IActionResult> MarkCategoryRead(string category, CancellationToken ct)
    {
        await service.MarkCategoryRead(Actor, category, ct);
        return NoContent();
    }
    [HttpGet]
    public async Task<object> List([FromQuery] bool unreadOnly = false, [FromQuery] int limit = 30, CancellationToken ct = default) =>
        await service.List(Actor, unreadOnly, limit, ct);

    [HttpPatch("{id:long}/read")]
    public async Task<IActionResult> MarkRead(long id, CancellationToken ct)
    {
        await service.MarkRead(Actor, id, ct);
        return NoContent();
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct)
    {
        await service.MarkAllRead(Actor, ct);
        return NoContent();
    }
}
