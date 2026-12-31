using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("LichSuDonHang", Schema = "dbo")]
public sealed class LichSuDonHang
{
    [Key]
    public long MaLichSuDonHang
    {
        get; set;
    }
    public int MaDonHang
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
    [MaxLength(500)]
    public string? GhiChu
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}

