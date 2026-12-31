using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Stores;

public sealed record StoreRequest([Required, MaxLength(150)] string TenCuaHang, [Required, MaxLength(255)] string DiaChi,
    [Required, MaxLength(30)] string MaSoThue, [MaxLength(500)] string? HinhAnh = null, [MaxLength(2000)] string? MoTa = null,
    [MaxLength(500)] string? HinhAnhGiayPhep = null, [Range(-180, 180)] decimal? KinhDo = null, [Range(-90, 90)] decimal? ViDo = null,
    [MaxLength(20)] string? Hotline = null, [MaxLength(100)] string? GioLamViec = null,
    [RegularExpression("PERSONAL|HOUSEHOLD|COMPANY")] string? LoaiHinhKinhDoanh = null);

