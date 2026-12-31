using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Shipping;

// Carrier-agnostic webhook shape: a real 3rd-party integration maps that
// carrier's payload into this before calling ShippingService.Webhook.
public sealed record ShippingWebhookRequest([Required] string Secret, [Required, MaxLength(100)] string MaVanDon,
    [Required, RegularExpression("PICKED_UP|IN_TRANSIT|DELIVERED|FAILED")] string TrangThai,
    [MaxLength(255)] string? ViTri = null, [Range(-90, 90)] decimal? ViDo = null,
    [Range(-180, 180)] decimal? KinhDo = null, [MaxLength(500)] string? GhiChu = null);
