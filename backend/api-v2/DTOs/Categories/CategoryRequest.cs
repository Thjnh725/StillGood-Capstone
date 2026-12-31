using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Categories;

public sealed record CategoryRequest([System.ComponentModel.DataAnnotations.Required, System.ComponentModel.DataAnnotations.MaxLength(100)] string TenDanhMuc, [System.ComponentModel.DataAnnotations.MaxLength(500)] string? MoTa, int? MaCuaHang = null, bool? TrangThai = null);

