using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Orders;

// Exactly one of Thu (weekly recurring) or NgayApDung (one specific date) must be set.
public sealed record PickupSlotRequest([Range(1, int.MaxValue)] int MaCuaHang, [Range(1, 7)] int? Thu, DateOnly? NgayApDung,
    [Required, RegularExpression(@"^\d{2}:\d{2}$")] string GioBatDau, [Required, RegularExpression(@"^\d{2}:\d{2}$")] string GioKetThuc,
    // High fixed default: capacity is an internal anti-overbooking safety net, not something sellers configure.
    [Range(1, 1000)] int SucChua = 500);

public sealed record PickupSlotUpdateRequest(
    [RegularExpression(@"^\d{2}:\d{2}$")] string? GioBatDau = null, [RegularExpression(@"^\d{2}:\d{2}$")] string? GioKetThuc = null,
    [Range(1, 1000)] int? SucChua = null, [RegularExpression("^(ACTIVE|INACTIVE)$")] string? TrangThai = null);
