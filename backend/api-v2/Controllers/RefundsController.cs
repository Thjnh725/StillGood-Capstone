using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Staff,Admin"), Route("api/refunds")]
public sealed class RefundsController(IRefundService service, IBankInfoService bank) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get([FromQuery] int? maKhieuNai, CancellationToken ct) => await service.Get(Actor, maKhieuNai, ct);

    [HttpPost]
    public async Task<HoanTien> Create(RefundRequest r, CancellationToken ct) => await service.Create(Actor, r, ct);

    // Full bank details of the buyer for a complaint. Staff/admin only; each read is logged.
    [HttpGet("bank-info/{maKhieuNai:int}")]
    public async Task<object> BankInfo(int maKhieuNai, CancellationToken ct) => await bank.Reveal(Actor, maKhieuNai, ct);

    [HttpPatch("{id:long}/status")]
    public async Task<IActionResult> Status(long id, RefundStatusRequest r, CancellationToken ct)
    {
        await service.Status(Actor, id, r, ct);
        return NoContent();
    }

}

