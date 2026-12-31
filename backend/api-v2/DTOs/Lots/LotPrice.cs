using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Lots;

public sealed record LotPrice(decimal GiaGoc, decimal GiaBan, decimal PhanTramGiam);

