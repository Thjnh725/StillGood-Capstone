using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Append-only wallet ledger. Every balance change is written here first; the
// cached columns on ViCuaHang are updated in the same transaction as a
// derived total, never edited independently. See
// FINANCE_AND_DISPUTES_SPEC.md §2.2 (LoaiBut values kept to the subset this
// MVP actually books: TAM_GIU_DOANH_THU, HOA_HONG, PHI_THANH_TOAN,
// TRU_HOAN_TIEN, GIAI_PHONG, RUT_TIEN).
[Table("SoCaiVi", Schema = "dbo")]
public sealed class SoCaiVi
{
    [Key]
    public long MaButToan { get; set; }
    public int MaCuaHang { get; set; }
    [MaxLength(30)]
    [Required]
    public string LoaiBut { get; set; } = "";
    // Dương = tăng số dư liên quan, âm = giảm.
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTien { get; set; }
    public int? MaDonHang { get; set; }
    public long? MaHoanTien { get; set; }
    // Khiếu nại gây ra bút toán (phí xử lý chỉ tính một lần cho mỗi khiếu nại).
    public int? MaKhieuNai { get; set; }
    public int? MaRutTien { get; set; }
    [MaxLength(500)]
    public string? GhiChu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
