using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Shipping;

// Outbound payload to the external carrier when a shipment is assigned.
// The carrier later calls back with ShippingWebhookRequest using the same
// MaVanDon and the shared secret.
public sealed record CarrierShipmentRequest([Required, MaxLength(100)] string MaVanDon,
    [Range(-90, 90)] decimal? ViDoLayHang, [Range(-180, 180)] decimal? KinhDoLayHang,
    [Range(-90, 90)] decimal? ViDoGiaoHang, [Range(-180, 180)] decimal? KinhDoGiaoHang,
    [Required] string WebhookUrl, [Required] string Secret,
    string? TenCuaHang = null, string? TenNguoiNhan = null, string? SdtNguoiNhan = null,
    string? DiaChiGiao = null, string? MoTaHang = null, decimal? SoTienCOD = null,
    string? LoaiDichVu = null);
