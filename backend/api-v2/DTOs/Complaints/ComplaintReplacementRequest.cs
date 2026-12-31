using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Complaints;

// Records that the replacement goods were handed over: the seller for a tier-1 request, an admin for a complaint.
// HinhThuc is SHIP (sent, MaVanDon optional) or HAND (handed over in person); it defaults to SHIP.
// HanSuDungHangDoi (required, a calendar date in Vietnam) and MaLoHangDoi (optional) identify the goods actually handed over,
// because a later request about the replacement is judged by its own expiry date.
public sealed record ComplaintReplacementRequest([MaxLength(100)] string? MaVanDon, [Required, MaxLength(500)] string GhiChu,
    [RegularExpression("^(SHIP|HAND)$")] string? HinhThuc = null,
    DateTime? HanSuDungHangDoi = null, [MaxLength(50)] string? MaLoHangDoi = null);

// Admin settles a replacement the buyer says never arrived, or that nobody confirmed in time.
// RECEIVED needs a note and evidence (BangChungUrl); REDELIVER makes the seller send it again; REFUND swaps it for a full refund.
public sealed record ComplaintReplacementVerifyRequest([Required, RegularExpression("^(RECEIVED|REDELIVER|REFUND)$")] string KetQua,
    [Required, MaxLength(500)] string GhiChu, [MaxLength(500)] string? BangChungUrl = null);

// The seller agreed to replace the goods but cannot: OUT_OF_STOCK, NO_SUITABLE_LOT or OTHER (then a note of at least 10 characters).
public sealed record ComplaintReplacementUnavailableRequest([Required, RegularExpression("^(OUT_OF_STOCK|NO_SUITABLE_LOT|OTHER)$")] string LyDo,
    [MaxLength(500)] string? GhiChu = null);

// Result of inspecting goods that came back. RESELLABLE puts them back into the stock of their own lot; NOT_RESELLABLE does not.
// SoLuong defaults to the whole line.
public sealed record ComplaintReturnedGoodsRequest([Required, RegularExpression("^(RESELLABLE|NOT_RESELLABLE)$")] string KetQua,
    [Range(1, 100000)] int? SoLuong = null, [MaxLength(500)] string? GhiChu = null);
