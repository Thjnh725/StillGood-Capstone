using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("BaoCaoDanhGia", Schema = "dbo")]
public sealed class BaoCaoDanhGia
{
    [Key] public int MaBaoCao { get; set; }
    public int MaDanhGia { get; set; }
    public int MaNguoiMua { get; set; }
    [Required, MaxLength(1000)] public string LyDo { get; set; } = "";
    [Required, MaxLength(20)] public string TrangThai { get; set; } = "SUBMITTED";
    public int? MaNhanVien { get; set; }
    [MaxLength(1000)] public string? KetQua { get; set; }
    public DateTime NgayTao { get; set; } = DateTime.UtcNow;
    public DateTime? NgayXuLy { get; set; }
}
