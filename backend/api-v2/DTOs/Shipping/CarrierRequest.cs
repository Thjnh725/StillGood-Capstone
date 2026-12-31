using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Shipping;

// Admin-managed carrier record, used for both create and update. KhuVucPhucVu
// holds Tỉnh/Thành phố names, comma-separated; null/empty means "serves
// everywhere" (see ShippingService.AutoAssignCarrier).
public sealed record CarrierRequest([Required, MaxLength(30)] string MaDonVi, [Required, MaxLength(100)] string TenDVVC,
    bool LaDonViNoiBo, [Range(typeof(decimal), "0", "100")] decimal? TyLeGiaoThanhCong,
    [RegularExpression("ACTIVE|INACTIVE")] string TrangThai = "ACTIVE",
    [MaxLength(400)] string? KhuVucPhucVu = null, [Range(typeof(decimal), "0", "100000000")] decimal? CuocCoBan = null,
    [Range(0, 1000)] int UuTien = 100);
