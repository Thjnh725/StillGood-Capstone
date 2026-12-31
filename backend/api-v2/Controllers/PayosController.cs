using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Text.Json;
namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/payments/payos")]
public sealed class PayosController(IPayosPaymentService service) : ApiControllerBase
{
    public sealed record CreateRequest(Guid? MaNhomDonHang, Guid? GroupId);
    [HttpPost, Authorize(Roles = "Buyer")]
    public Task<object> Create(CreateRequest r, CancellationToken ct)
    {
        var id = r.MaNhomDonHang ?? r.GroupId;
        Guard.Require(id.HasValue && id.Value != Guid.Empty, "Nhóm đơn hàng không hợp lệ.");
        return service.Create(id!.Value, Actor.Id, ct);
    }
    [HttpGet("groups/{id:guid}"), Authorize(Roles = "Buyer")]
    public Task<object> Status(Guid id, CancellationToken ct) => service.Status(id, Actor.Id, ct);
    [HttpPost("webhook"), AllowAnonymous, RequestSizeLimit(65536)]
    public async Task<object> Webhook(JsonElement payload, CancellationToken ct)
    {
        await service.Notify(payload, ct);
        return new { received = true };
    }
}
