using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("ViPham", Schema = "dbo")]
public sealed class ViPham
{
    [Key]
    public long MaViPham { get; set; }
    public int MaCuaHang { get; set; }
    public int? MaKhieuNai { get; set; }
    public byte Diem { get; set; }
    [MaxLength(30)]
    [Required]
    public string LoaiViPham { get; set; } = "";
    [MaxLength(500)]
    public string? GhiChu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
