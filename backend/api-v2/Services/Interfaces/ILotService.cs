namespace StillGood.Api.V2.Services.Interfaces;

public interface ILotService
{
    Task<LoSanPham> CreateLot(int sellerId, LotRequest r, CancellationToken ct);
    Task<LotPrice> SetPrice(int lotId, int sellerId, PriceRequest r, CancellationToken ct);
    Task<object> Get(RequestActor actor, int productId, CancellationToken ct);
    Task<object> Location(RequestActor actor, int id, CancellationToken ct);
    Task<object> History(RequestActor actor, int id, CancellationToken ct);
    Task Status(RequestActor actor, int id, StatusRequest r, CancellationToken ct);
}

