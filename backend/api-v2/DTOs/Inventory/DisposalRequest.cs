using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Inventory;

public sealed record DisposalRequest([Range(1, int.MaxValue)] int SoLuong, [Required] string HinhThucXuLy, [MaxLength(500)] string? GhiChu);

