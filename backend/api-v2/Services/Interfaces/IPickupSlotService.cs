namespace StillGood.Api.V2.Services.Interfaces;

public interface IPickupSlotService
{
    Task<object> Available(int maCuaHang, DateOnly ngay, CancellationToken ct);
    Task<object> SellerList(RequestActor actor, CancellationToken ct);
    Task<object> SellerCreate(RequestActor actor, PickupSlotRequest r, CancellationToken ct);
    Task<object> SellerUpdate(RequestActor actor, int maKhungGio, PickupSlotUpdateRequest r, CancellationToken ct);
    Task Reserve(int maKhungGio, DateOnly ngay, CancellationToken ct);
    Task Release(int maKhungGio, DateOnly ngay, CancellationToken ct);
}
