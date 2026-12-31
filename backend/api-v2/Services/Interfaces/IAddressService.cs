namespace StillGood.Api.V2.Services.Interfaces;

public interface IAddressService
{
    Task<object> Get(RequestActor actor, CancellationToken ct);
    Task<DiaChiNguoiMua> Create(RequestActor actor, AddressRequest r, CancellationToken ct);
    Task<DiaChiNguoiMua> Update(RequestActor actor, int id, AddressRequest r, CancellationToken ct);
    Task<bool> Delete(RequestActor actor, int id, CancellationToken ct);
}

