using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Lots;

public sealed record LotRequest([Range(1, int.MaxValue)] int MaSanPham, [Required, MaxLength(100)] string MaLoCuaNguoiBan,
    [Required, MaxLength(50)] string DonViTinh, DateTime NgayNhap, DateTime HanSuDung, [Range(1, int.MaxValue)] int SoLuongNhap,
    [Range(0, 100)] decimal PhanTramGiamToiThieu, [Range(0, 100)] decimal PhanTramGiamToiDa,
    DateTime? NgaySanXuat = null, [MaxLength(100)] string? ViTriKho = null, [Range(typeof(decimal), "0", "9999999999999999")] decimal? GiaBan = null,
    [RegularExpression("^(DATE_ONLY|DATE_TIME|LEGACY_INSTANT)$")] string? LoaiHanSuDung = null,
    DateOnly? NgayHanSuDungTrenNhan = null, [MaxLength(50)] string? HanSuDungThoiDiem = null);

