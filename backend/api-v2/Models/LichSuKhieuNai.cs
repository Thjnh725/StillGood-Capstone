using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("LichSuKhieuNai", Schema = "dbo")]
public sealed class LichSuKhieuNai
{
    [Key]
    public long MaLichSu
    {
        get; set;
    }
    public int MaKhieuNai
    {
        get; set;
    }
    [MaxLength(30)]
    public string? TrangThaiCu
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThaiMoi { get; set; } = "";
    [MaxLength(20)]
    [Required]
    public string NguoiThucHienLoai { get; set; } = "";
    public int? NguoiThucHienId
    {
        get; set;
    }
    [MaxLength(1000)]
    public string? GhiChu
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}

