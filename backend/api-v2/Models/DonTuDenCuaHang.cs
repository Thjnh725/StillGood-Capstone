using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DonTuDenCuaHang", Schema = "dbo")]
public sealed class DonTuDenCuaHang
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.None)]
    public int MaDonHang
    {
        get; set;
    }
    [MaxLength(20)]
    [Required]
    public string MaXacNhan { get; set; } = "";
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGianNhanDuKien
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime HanNhan
    {
        get; set;
    }
    public int? MaKhungGio
    {
        get; set;
    }
    public DateOnly? NgayNhan
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianNhanThucTe
    {
        get; set;
    }
}

