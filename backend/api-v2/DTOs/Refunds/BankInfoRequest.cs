using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Refunds;

// Where the buyer wants the refund sent. Validated again on the server (digits only, sensible lengths).
public sealed record BankInfoRequest([Required, MaxLength(100)] string TenNganHang, [Required, MaxLength(32)] string SoTaiKhoan,
    [Required, MaxLength(100)] string TenChuTaiKhoan);
