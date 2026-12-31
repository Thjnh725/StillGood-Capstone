using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Wallet;

public sealed record ViolationApplyRequest([AllowedValues((byte)0, (byte)1, (byte)3, (byte)4)] byte MucViPham,
    [Range(1, 365)] int? SoNgayKhoa, [MaxLength(500)] string? LyDo);
