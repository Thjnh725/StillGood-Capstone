using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Refunds;

// SUCCEEDED must carry the reference of the real transfer (MaThamChieu) and/or a link to the proof image (ChungTuUrl).
public sealed record RefundStatusRequest([Required, RegularExpression("PROCESSING|SUCCEEDED|FAILED")] string TrangThai,
    [MaxLength(100)] string? MaThamChieu = null, [MaxLength(500)] string? ChungTuUrl = null);
