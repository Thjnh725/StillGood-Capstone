using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Buyer"), Route("api/cart")]
public sealed class CartController(ICartService service) : ApiControllerBase
{
    [HttpGet]
    public Task<object> Get(CancellationToken ct) => service.Cart(Actor.Id, ct);

    [HttpPut("items")]
    public async Task<IActionResult> Set(CartRequest r, CancellationToken ct)
    {
        await service.SetCart(Actor.Id, r, ct);
        return NoContent();
    }

    [HttpDelete("items/{lotId:int}")]
    public async Task<IActionResult> Remove(int lotId, CancellationToken ct)
    {
        await service.RemoveCart(Actor.Id, lotId, ct);
        return NoContent();
    }

}

