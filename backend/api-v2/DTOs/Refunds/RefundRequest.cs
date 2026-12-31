using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Refunds;

public sealed record RefundRequest([Range(1, long.MaxValue)] long MaGiaoDich, [Range(1, int.MaxValue)] int MaChiTietDonHang, [Range(1, int.MaxValue)] int MaKhieuNai,
    [Range(1, int.MaxValue)] int SoLuongHoan, [Range(0.01, 9999999999999999d)] decimal SoTienHoan, [Required, MaxLength(500)] string LyDo);

