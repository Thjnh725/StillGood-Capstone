namespace StillGood.Api.V2.Services.Interfaces;

public interface IAvailabilityService
{
    Task CheckSellable(LoSanPham lot, SanPham p, int quantity, DateTime now, CancellationToken ct);
}

