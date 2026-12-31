using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/reviews")]
public sealed class ReviewsController(IReviewService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get([FromQuery] int productId, [FromQuery] byte? stars, [FromQuery] bool? hasMedia, CancellationToken ct) => await service.Get(Actor, productId, stars, hasMedia, ct);

    [HttpPost, Authorize(Roles = "Buyer")]
    public async Task<DanhGiaSanPham> Create(ReviewRequest r, CancellationToken ct) => await service.Create(Actor, r, ct);

    [HttpPost("{id:int}/reports"), Authorize(Roles = "Buyer")]
    public async Task<IActionResult> Report(int id, ReviewReportRequest r, CancellationToken ct)
    {
        await service.Report(Actor, id, r, ct);
        return NoContent();
    }
    [HttpGet("reports"), Authorize(Roles = "Buyer,Admin")]
    public async Task<object> Reports(CancellationToken ct) => await service.Reports(Actor, ct);

    [HttpPatch("reports/{id:int}"), Authorize(Roles = "Admin")]
    public async Task<IActionResult> Moderate(int id, ReviewModerationRequest r, CancellationToken ct)
    {
        await service.Moderate(Actor, id, r, ct);
        return NoContent();
    }

}

