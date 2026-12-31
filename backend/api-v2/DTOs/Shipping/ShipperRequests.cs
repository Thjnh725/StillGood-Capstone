using System.ComponentModel.DataAnnotations;
using StillGood.Api.V2.Security;
namespace StillGood.Api.V2.DTOs.Shipping;

// A shipper (or a UI) sends an ACTION. The target status is decided by the server's state machine.
public sealed record ShipmentActionRequest(
    [Required, MaxLength(30)] string Action,
    [MaxLength(30)] string? FailureReason = null,
    [MaxLength(500)] string? Note = null,
    DateTime? RescheduleAt = null,
    bool CodConfirmed = false);

public sealed record AssignShipperRequest([Range(1, int.MaxValue)] int ShipperId);

public sealed record CreateShipperRequest(
    [Range(1, int.MaxValue)] int MaDVVC,
    [Required, MaxLength(100)] string HoTen,
    [Required, MaxLength(15)] string SDT,
    [Username(registration: true, buyer: false)] string TaiKhoan,
    [Required(AllowEmptyStrings = true), MinLength(8), MaxLength(72)] string MatKhau,
    bool LaDieuPhoi = false);

public sealed record SetShipperStatusRequest([Required, MaxLength(20)] string TrangThai);

public sealed record WorkStatusRequest([Required, MaxLength(20)] string TrangThai);
