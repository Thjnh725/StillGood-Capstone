using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Payments;

public sealed record MomoIpn([Required] string PartnerCode, [Required] string OrderId, [Required] string RequestId, long Amount,
    [Required] string OrderInfo, [Required] string OrderType, long TransId, int ResultCode, [Required] string Message,
    [Required] string PayType, long ResponseTime, string ExtraData, [Required] string Signature);

