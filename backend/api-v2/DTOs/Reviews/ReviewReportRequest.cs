using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Reviews;
public sealed record ReviewReportRequest([Required, MaxLength(1000)] string LyDo);
public sealed record ReviewModerationRequest(bool GoDanhGia, [Required, MaxLength(1000)] string KetQua);
