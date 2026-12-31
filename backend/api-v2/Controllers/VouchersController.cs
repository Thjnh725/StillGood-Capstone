using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize, Route("api/vouchers")]
public sealed class VouchersController(IVoucherService service) : ApiControllerBase
{
    [HttpGet("mine"), Authorize(Roles = "Seller,Staff,Admin")]
    public async Task<object> Mine(CancellationToken ct) => await service.Mine(Actor, ct);

    [HttpPost, Authorize(Roles = "Seller,Admin")]
    public Task<KhuyenMai> Create(VoucherRequest r, CancellationToken ct) => service.Create(Actor, r, ct);

    [HttpPut("{id:int}"), Authorize(Roles = "Seller,Admin")]
    public Task<KhuyenMai> Update(int id, VoucherRequest r, CancellationToken ct) => service.Update(Actor, id, r, ct);

    // Pause / resume. Deliberately separate from Update so it is always allowed, even once the
    // program has been used and its offer is locked.
    [HttpPatch("{id:int}/status"), Authorize(Roles = "Seller,Admin")]
    public Task<KhuyenMai> SetStatus(int id, VoucherStatusRequest r, CancellationToken ct) => service.SetStatus(Actor, id, r.TrangThai, ct);

    [HttpGet("available"), Authorize(Roles = "Buyer")]
    public async Task<object> Available([FromQuery] List<int> maLoList, CancellationToken ct) => await service.Available(Actor, maLoList, ct);

    [HttpPost("preview-stack"), Authorize(Roles = "Buyer")]
    public Task<VoucherStackPreviewResponse> PreviewStack(VoucherStackPreviewRequest r, CancellationToken ct) => service.PreviewStack(Actor, r, ct);

    [HttpPost("preview"), Authorize(Roles = "Buyer")]
    public Task<VoucherPreviewResponse> Preview(VoucherPreviewRequest r, CancellationToken ct) => service.Preview(Actor, r, ct);
}
