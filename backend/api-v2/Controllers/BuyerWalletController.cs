using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

// Ví StillGood của chính người đang đăng nhập; không có tham số nào chọn ví của người khác.
[ApiController, Authorize(Roles = "Buyer"), Route("api/buyer-wallet")]
public sealed class BuyerWalletController(IBuyerWalletService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get([FromQuery] int page = 1, CancellationToken ct = default) => await service.Get(Actor, page, ct);
}
