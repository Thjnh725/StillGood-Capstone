using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("KhungGioNhanHang", Schema = "dbo")]
public sealed class KhungGioNhanHang
{
    [Key]
    public int MaKhungGio { get; set; }
    public int MaCuaHang { get; set; }
    public byte Thu { get; set; }
    // Set only for a one-off, specific-date slot; null means it recurs weekly on Thu.
    public DateOnly? NgayApDung { get; set; }
    public TimeOnly GioBatDau { get; set; }
    public TimeOnly GioKetThuc { get; set; }
    public int SucChua { get; set; }
    [MaxLength(20)]
    [Required]
    public string TrangThai { get; set; } = "ACTIVE";
}
