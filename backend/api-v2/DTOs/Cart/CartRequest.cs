using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Cart;

public sealed record CartRequest([Range(1, int.MaxValue)] int MaLo, [Range(1, 10000)] int SoLuong);

