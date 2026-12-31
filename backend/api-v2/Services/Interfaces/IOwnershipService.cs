namespace StillGood.Api.V2.Services.Interfaces;

public interface IOwnershipService
{
    Task<CuaHang> OwnedStore(int storeId, int sellerId, CancellationToken ct, bool approved = false);
    Task<SanPham> OwnedProduct(int id, int sellerId, CancellationToken ct);
}

