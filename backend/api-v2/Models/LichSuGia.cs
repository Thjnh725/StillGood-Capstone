using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("LichSuGia", Schema = "dbo")]
public sealed class LichSuGia
{
    [Key]
    public long MaLichSuGia
    {
        get; set;
    }
    public int MaLo
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiaGoc
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal DonGiaSauGiam
    {
        get; set;
    }
    [Column(TypeName = "decimal(5,2)")]
    public decimal PhanTramGiam
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string LoaiThayDoi { get; set; } = "";
    [MaxLength(20)]
    [Required]
    public string NguoiThucHienLoai { get; set; } = "";
    public int? NguoiThucHienId
    {
        get; set;
    }
    [MaxLength(500)]
    public string? LyDo
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiDiemBatDau
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiDiemKetThuc
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

