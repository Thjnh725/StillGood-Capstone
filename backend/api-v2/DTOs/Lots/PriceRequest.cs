using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Lots;

public sealed record PriceRequest([Range(0, 100)] decimal? PhanTramGiam, [Range(typeof(decimal), "0", "9999999999999999")] decimal? GiaBan, bool TuDong = false, [MaxLength(500)] string? LyDo = null);

