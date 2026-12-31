using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Orders;

public sealed record PickupConfirmRequest([Required, MaxLength(20)] string MaXacNhan);
