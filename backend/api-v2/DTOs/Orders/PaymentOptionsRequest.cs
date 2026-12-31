using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Orders;

public sealed record PaymentOptionsRequest([Required] string LoaiNhanHang, List<int>? MaLoList = null);
