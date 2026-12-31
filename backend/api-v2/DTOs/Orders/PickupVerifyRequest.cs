using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Orders;

public sealed record PickupVerifyRequest([MaxLength(200)] string? QrPayload = null, int? MaDonHang = null, [MaxLength(20)] string? MaXacNhan = null);
