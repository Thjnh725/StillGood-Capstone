using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Complaints;

// The seller's answer to a complaint. AGREE must propose how to settle it; DISAGREE must explain and attach evidence.
public sealed record ComplaintSellerResponseRequest(
    [Required, RegularExpression("^(AGREE|DISAGREE)$")] string QuanDiem,
    [RegularExpression("^(REPLACE|FULL_REFUND)$")] string? PhuongAnDeNghi = null,
    [MaxLength(900)] string? NoiDung = null,
    string[]? HinhAnh = null);
