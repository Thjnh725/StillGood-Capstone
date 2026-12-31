using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Orders;

// One pickup slot choice per store, so a STORE_PICKUP checkout spanning
// several stores can book a different day/time at each of them.
public sealed record CheckoutPickupSlot([Required] int MaCuaHang, [Required] int MaKhungGio, [Required] DateOnly NgayNhan);

// Per-store fulfilment choice, so one order can deliver from one store and be
// picked up at another, each with its own voucher. When Stores is supplied it
// overrides the legacy single LoaiNhanHang/MaDiaChi/PickupSlots/MaKhuyenMai fields.
public sealed record CheckoutStoreChoice([Range(1, int.MaxValue)] int MaCuaHang, [Required, RegularExpression("^(DELIVERY|STORE_PICKUP)$")] string LoaiNhanHang,
    int? MaDiaChi = null, [RegularExpression("^(STANDARD|EXPRESS)$")] string? LoaiDichVu = null,
    CheckoutPickupSlot? PickupSlot = null, [MaxLength(30)] string? MaKhuyenMai = null);

public sealed record CheckoutItemChoice([Range(1, int.MaxValue)] int MaLo, [Range(1, int.MaxValue)] int SoLuong);

public sealed record CheckoutRequest(string? LoaiNhanHang, int? MaDiaChi, int? MaDVVC = null,
    List<CheckoutPickupSlot>? PickupSlots = null, [MaxLength(500)] string? GhiChu = null, string PhuongThucThanhToan = "CASH",
    [RegularExpression("^(STANDARD|EXPRESS)$")] string? LoaiDichVu = null,
    // Null or empty checks out the entire cart, for backward compatibility.
    List<int>? MaLoList = null, [MaxLength(30)] string? MaKhuyenMai = null,
    List<CheckoutStoreChoice>? Stores = null,
    // One platform (SAN) code, applied on top of the per-store shop codes when Stores is supplied.
    [MaxLength(30)] string? MaKhuyenMaiSan = null,
    // One free-shipping (FREESHIP) platform code; needs Stores, since the fee is per delivered store.
    [MaxLength(30)] string? MaKhuyenMaiVanChuyen = null,
    // Optional client key for paying with the StillGood wallet: sending the same key again returns the first result
    // instead of charging twice (a double click, a retry after a timeout).
    [RegularExpression("^[A-Za-z0-9_-]{8,64}$")] string? MaYeuCauThanhToan = null,
    List<CheckoutItemChoice>? Items = null,
    [MaxLength(64)] string? XacNhanGiaoHang = null);

