namespace StillGood.Api.V2.Services.Interfaces;

public interface ICartService
{
    Task<object> Cart(int buyerId, CancellationToken ct);
    Task SetCart(int buyerId, CartRequest r, CancellationToken ct);
    Task RemoveCart(int buyerId, int lotId, CancellationToken ct);
}

