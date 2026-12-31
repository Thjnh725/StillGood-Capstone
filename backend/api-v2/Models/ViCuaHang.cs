using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Cached balance; always derivable as a sum over SoCaiVi (the ledger) — this
// table exists only so reading a seller's balance doesn't mean summing their
// whole ledger history on every request. See FINANCE_AND_DISPUTES_SPEC.md §2.
[Table("ViCuaHang", Schema = "dbo")]
public sealed class ViCuaHang
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.None)]
    public int MaCuaHang { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoDuKhaDung { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoDuTamGiu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CapNhatLuc { get; set; } = DateTime.UtcNow;
}
