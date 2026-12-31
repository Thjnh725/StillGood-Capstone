using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
namespace StillGood.Api.V2.Controllers;

[ApiController, Authorize(Roles = "Buyer"), Route("api/addresses")]
public sealed class AddressesController(IAddressService service) : ApiControllerBase
{
    [HttpGet]
    public async Task<object> Get(CancellationToken ct) => await service.Get(Actor, ct);

    [HttpPost]
    public Task<DiaChiNguoiMua> Create(AddressRequest r, CancellationToken ct) => service.Create(Actor, r, ct);

    [HttpPut("{id:int}")]
    public Task<DiaChiNguoiMua> Update(int id, AddressRequest r, CancellationToken ct) => service.Update(Actor, id, r, ct);

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        return await service.Delete(Actor, id, ct) ? NoContent() : NotFound();
    }

}

