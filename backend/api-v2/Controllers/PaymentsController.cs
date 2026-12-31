using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Payments;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Services.Interfaces;

namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/payments")]
public sealed class PaymentsController(
    IPaymentService service,
    IMoMoPaymentService momo,
    IConfiguration config,
    IWebHostEnvironment env) : ApiControllerBase
{
    [HttpGet("groups/{id:guid}")]
    public async Task<object> Get(Guid id, CancellationToken ct) => await service.Get(Actor, id, ct);

    [HttpPost("momo"), Authorize(Roles = "Buyer")]
    public Task<object> Momo(MomoCreateRequest r, CancellationToken ct) => momo.Create(r.MaNhomDonHang, Actor.Id, ct);

    [HttpPost("momo-ipn"), AllowAnonymous]
    public async Task<IActionResult> Ipn(MomoIpn r, CancellationToken ct)
    {
        await momo.Notify(r, ct);
        return NoContent();
    }

    [HttpPost("mock-simulate"), Authorize(Roles = "Buyer,Admin")]
    public async Task<object> MockSimulate([FromBody] MockSimulateRequest r, CancellationToken ct)
    {
        if (env.IsProduction() || (!env.IsDevelopment() && !env.IsEnvironment("Testing") && !env.IsEnvironment("Test")))
            throw new ApiException(404, "Endpoint không tồn tại.");

        var enabled = config.GetValue<bool>("DemoPayments:Enabled") || env.IsDevelopment() || env.IsEnvironment("Testing") || env.IsEnvironment("Test");
        if (!enabled)
            throw new ApiException(403, "Thanh toán mô phỏng nội bộ chỉ được hỗ trợ trong môi trường thử nghiệm/demo.");

        return await service.MockSimulate(Actor, r, ct);
    }
}
