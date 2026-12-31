using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Shipping;

public sealed record ShippingFeeRequest([Range(1, int.MaxValue)] int MaCuaHang, [Range(1, int.MaxValue)] int MaDiaChi,
    [Range(1, 30000)] int TrongLuongGram, [RegularExpression("STANDARD|EXPRESS")] string LoaiDichVu);

public sealed record ShippingFeeResponse(decimal PhiVanChuyen, decimal KhoangCachKm, string LoaiDichVu,
    DateTime DuKienGiaoTu, DateTime DuKienGiaoDen);
