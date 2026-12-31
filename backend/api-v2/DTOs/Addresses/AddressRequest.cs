using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Addresses;

public sealed record AddressRequest(
    [Required(ErrorMessage = "Vui lòng nhập địa chỉ."), MaxLength(500)] string DiaChi,
    [Required(ErrorMessage = "Vui lòng nhập tên người nhận."), MinLength(2, ErrorMessage = "Tên người nhận phải có ít nhất 2 ký tự."), MaxLength(100, ErrorMessage = "Tên người nhận không được vượt quá 100 ký tự.")] string TenNguoiNhan,
    [Required(ErrorMessage = "Vui lòng nhập số điện thoại."), RegularExpression(@"^0(?:3|5|7|8|9)[0-9]{8}$", ErrorMessage = "Số điện thoại không đúng định dạng Việt Nam.")] string SDT,
    bool MacDinh = false,
    [Range(-180, 180)] decimal? KinhDo = null,
    [Range(-90, 90)] decimal? ViDo = null);

