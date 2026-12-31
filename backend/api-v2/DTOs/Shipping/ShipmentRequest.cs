using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Shipping;

public sealed record ShipmentRequest([Range(1, int.MaxValue)] int MaDonHang, [Range(1, 30000)] int TrongLuongGram,
    [Range(typeof(decimal), "0.1", "200")] decimal? ChieuDaiCm = null, [Range(typeof(decimal), "0.1", "200")] decimal? ChieuRongCm = null,
    [Range(typeof(decimal), "0.1", "200")] decimal? ChieuCaoCm = null, int? MaDVVC = null);
