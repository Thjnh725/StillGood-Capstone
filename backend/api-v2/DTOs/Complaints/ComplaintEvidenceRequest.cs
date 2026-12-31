using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Complaints;
public sealed record ComplaintEvidenceRequest([Required, MaxLength(1000)] string NoiDung, string[]? HinhAnh = null);
// The buyer takes a request back before anything irreversible happened.
public sealed record ComplaintWithdrawRequest([MaxLength(500)] string? LyDo = null);
public sealed record ComplaintStatusRequest([Required] string TrangThai, [MaxLength(500)] string? LyDo = null,
    [RegularExpression("^(REPLACE|FULL_REFUND|REJECT)$")] string? PhuongAnXuLy = null);
