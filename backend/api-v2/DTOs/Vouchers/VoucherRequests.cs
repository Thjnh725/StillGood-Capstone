using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Vouchers;

// PhamVi/MaCuaHang and who funds the discount (NguonTaiTro) are never taken
// from the client — VoucherService derives them from the actor's role
// (Admin -> SAN + platform funded, Seller -> CUA_HANG + their own store +
// seller funded), so a seller can never create a platform-wide voucher, one
// for another store, or shift the cost of a discount onto the platform.
public sealed record VoucherRequest(
    [Required, MaxLength(30), RegularExpression("^[A-Za-z0-9]{3,30}$")] string Ma,
    [MaxLength(100)] string? TenChuongTrinh,
    [MaxLength(255)] string? MoTa,
    [RegularExpression("PHAN_TRAM|SO_TIEN")] string LoaiGiam,
    [Range(typeof(decimal), "0.01", "100000000")] decimal GiaTri,
    [Range(typeof(decimal), "0.01", "100000000")] decimal? GiamToiDa,
    [Range(typeof(decimal), "0", "100000000")] decimal DonToiThieu,
    [Range(1, 1000000)] int? SoLuong,
    [Range(1, 100)] int MoiNguoiToiDa,
    [Required] DateTime HieuLucTu,
    [Required] DateTime HieuLucDen,
    [RegularExpression("ACTIVE|INACTIVE")] string TrangThai = "ACTIVE",
    // GIAM_GIA = discount on goods (default); FREESHIP = covers part of the shipping fee. Only a platform voucher can be FREESHIP.
    [RegularExpression("GIAM_GIA|FREESHIP")] string LoaiUuDai = "GIAM_GIA",
    [MaxLength(4)] List<string>? NhomHanSuDung = null);

public sealed record VoucherStatusRequest([RegularExpression("ACTIVE|INACTIVE")] string TrangThai);

public sealed record VoucherPreviewRequest([Required, MaxLength(30)] string Ma,
    [MinLength(1)] List<int> MaLoList, int? MaCuaHang = null);

public sealed record VoucherPreviewResponse(bool HopLe, string? LyDo, decimal SoTienGiam,
    decimal SoTienGiamNguoiBan = 0, decimal SoTienGiamSan = 0, string? NguonTaiTro = null);

// Preview of a whole checkout: one optional shop code per store plus one optional platform code, judged in the
// same order checkout applies them (shop codes first, then the platform code on what is still payable).
public sealed record StoreVoucherCode([Range(1, int.MaxValue)] int MaCuaHang, [MaxLength(30)] string? Ma);
// A delivered store, so the shipping fee can be computed here (never taken from the client) for a FREESHIP code.
public sealed record DeliveryChoice([Range(1, int.MaxValue)] int MaCuaHang, [Range(1, int.MaxValue)] int MaDiaChi, [RegularExpression("^(STANDARD|EXPRESS)$")] string LoaiDichVu);
public sealed record VoucherStackPreviewRequest([MinLength(1)] List<int> MaLoList, List<StoreVoucherCode>? Stores = null, [MaxLength(30)] string? MaKhuyenMaiSan = null,
    List<DeliveryChoice>? Delivery = null, [MaxLength(30)] string? MaKhuyenMaiVanChuyen = null);

public sealed record VoucherPart(string Ma, bool HopLe, string? LyDo, decimal SoTienGiam, decimal SoTienGiamNguoiBan, decimal SoTienGiamSan, string? NguonTaiTro);
public sealed record StoreVoucherPart(int MaCuaHang, VoucherPart? Voucher);
// TongGiam* are discounts on goods. The shipping side is reported apart: the fee per delivered store as the server
// computed it, the FREESHIP code (VanChuyen) and how much of each store's fee it covers.
public sealed record VoucherStackPreviewResponse(List<StoreVoucherPart> Stores, VoucherPart? San, decimal TongGiam, decimal TongGiamNguoiBan, decimal TongGiamSan,
    VoucherPart? VanChuyen = null, Dictionary<int, decimal>? PhiVanChuyen = null, Dictionary<int, decimal>? GiamPhiVanChuyen = null);
