using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Append-only platform-side ledger, the counterpart of SoCaiVi (seller wallet).
// It exists so the money the platform funds (voucher subsidy) and earns
// (commission) is on the books and reconcilable per order, instead of being
// an unrecorded difference between what buyers paid and what sellers received.
// SoTien is from the platform's point of view: positive = in, negative = out.
[Table("SoCaiSan", Schema = "dbo")]
public sealed class SoCaiSan
{
    [Key]
    public long MaButToan { get; set; }
    [MaxLength(30)]
    [Required]
    public string LoaiBut { get; set; } = "";
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTien { get; set; }
    public int? MaDonHang { get; set; }
    public int? MaCuaHang { get; set; }
    public int? MaKhuyenMai { get; set; }
    public long? MaHoanTien { get; set; }
    [MaxLength(500)]
    public string? GhiChu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
