using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/chat")]
public sealed class ChatController(IChatService service) : ApiControllerBase
{
    [HttpGet("conversations")]
    public Task<object> Conversations([FromQuery] string? q, CancellationToken ct) => service.Conversations(Actor, q, ct);

    [HttpPost("conversations"), Authorize(Roles = "Buyer")]
    public Task<object> Start(StartConversationRequest r, CancellationToken ct) => service.StartOrGet(Actor, r.MaCuaHang, ct);

    [HttpGet("conversations/{id:int}/messages")]
    public Task<object> Messages(int id, [FromQuery] int? before, CancellationToken ct) => service.Messages(Actor, id, before, ct);

    [HttpPost("conversations/{id:int}/read")]
    public async Task<IActionResult> Read(int id, CancellationToken ct)
    {
        await service.MarkRead(Actor, id, ct);
        return NoContent();
    }
}
