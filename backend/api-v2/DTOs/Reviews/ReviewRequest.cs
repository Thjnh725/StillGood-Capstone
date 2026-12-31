using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Reviews;

public sealed record ReviewRequest([Range(1, int.MaxValue)] int MaChiTietDonHang, [Range(1, 5)] byte SoSao,
    [MaxLength(150)] string? TieuDe, [Required, MaxLength(2000)] string? NoiDung, string[]? HinhAnh = null, string[]? Tags = null);

