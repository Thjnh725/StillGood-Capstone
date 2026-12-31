using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Complaints;

// PhuongAnMongMuon (REPLACE or FULL_REFUND) is what the buyer asks for; the backend checks it against the shelf-life rule.
// LyDoNgoaiLe (HIDDEN_DEFECT, EXPIRY_MISMATCH, FOOD_SAFETY, EXPIRED_AT_DELIVERY, LEGAL) files a special-problem report for an admin instead.
public sealed record ComplaintRequest([Range(1, int.MaxValue)] int MaChiTietDonHang, [Required] string LoaiKhieuNai,
    [Required, MaxLength(150)] string TieuDe, [Required, MaxLength(2000)] string NoiDung, string[]? HinhAnh = null, string? PhuongAnMongMuon = null, string? LyDoNgoaiLe = null);
