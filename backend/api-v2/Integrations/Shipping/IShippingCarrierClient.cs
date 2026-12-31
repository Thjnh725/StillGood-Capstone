namespace StillGood.Api.V2.Integrations.Shipping;

public interface IShippingCarrierClient
{
    // Original (version 1) registration, kept for shipments created before the shipper workflow. Best-effort.
    Task Register(CarrierShipmentRequest request, CancellationToken ct);

    // Version 2, called only by the outbox worker (never inside a database transaction). Returns whether the carrier
    // accepted it; the worker retries when it did not. Calls are signed with the carrier's own secret.
    Task<CarrierCallResult> RegisterSigned(string carrierCode, CarrierRegistration registration, CancellationToken ct);
    Task<CarrierCallResult> CancelSigned(string carrierCode, string maVanDon, CancellationToken ct);
}

public sealed record CarrierCallResult(bool Success, string? Error = null);

// What a carrier needs to know about a parcel. It carries no secret; the carrier already has its own.
public sealed record CarrierRegistration(string MaVanDon, string LoaiDichVu, string? TenCuaHang, string? DiaChiLay, string? SdtCuaHang,
    string? TenNguoiNhan, string? SdtNguoiNhan, string? DiaChiGiao, string? MoTaHang, decimal SoTienCOD, decimal PhiVanChuyen, string EventsUrl);
