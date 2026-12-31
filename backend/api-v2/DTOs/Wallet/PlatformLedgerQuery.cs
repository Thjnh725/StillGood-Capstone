using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Wallet;

// Every filter is optional and they combine with AND. MaDonHang also matches refund lines, which are
// keyed by MaHoanTien rather than by order, through the refunded order line.
public sealed record PlatformLedgerQuery(
    [Range(1, int.MaxValue)] int? MaDonHang = null,
    [MaxLength(30)] string? LoaiBut = null,
    DateTime? TuNgay = null,
    DateTime? DenNgay = null,
    [Range(1, int.MaxValue)] int? MaKhuyenMai = null,
    [MaxLength(30)] string? Ma = null,
    [Range(1, 100000)] int Page = 1,
    [Range(1, 200)] int PageSize = 50);
