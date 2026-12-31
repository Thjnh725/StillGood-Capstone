using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Wallet;

public sealed record WithdrawRequest([Range(typeof(decimal), "1000", "1000000000")] decimal SoTien,
    [Required, MaxLength(200)] string TaiKhoanNganHang, int? MaCuaHang = null);

public sealed record WithdrawDecisionRequest([RegularExpression("DA_CHI|TU_CHOI")] string TrangThai,
    [MaxLength(500)] string? GhiChu = null);
