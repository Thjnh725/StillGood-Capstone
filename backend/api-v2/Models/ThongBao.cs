using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("ThongBao", Schema = "dbo")]
public sealed class ThongBao
{
    [Key]
    public long MaThongBao
    {
        get; set;
    }
    [MaxLength(10)]
    [Required]
    public string VaiTroNhan { get; set; } = "";
    public int MaNguoiNhan
    {
        get; set;
    }
    [MaxLength(50)]
    [Required]
    public string Loai { get; set; } = "";
    [MaxLength(200)]
    [Required]
    public string TieuDe { get; set; } = "";
    [MaxLength(1000)]
    [Required]
    public string NoiDung { get; set; } = "";
    public string? DuLieu
    {
        get; set;
    }
    public bool DaDoc
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGianTao
    {
        get; set;
    }
}
