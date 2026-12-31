using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("RutTien", Schema = "dbo")]
public sealed class RutTien
{
    [Key]
    public int MaRutTien { get; set; }
    public int MaCuaHang { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTien { get; set; }
    [MaxLength(200)]
    [Required]
    public string TaiKhoanNganHang { get; set; } = "";
    [MaxLength(20)]
    [Required]
    public string TrangThai { get; set; } = "CHO_DUYET";
    [MaxLength(500)]
    public string? GhiChu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGianYeuCau { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianXuLy { get; set; }
    public int? MaNhanVienXuLy { get; set; }
}
