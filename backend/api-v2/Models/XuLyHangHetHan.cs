using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("XuLyHangHetHan", Schema = "dbo")]
public sealed class XuLyHangHetHan
{
    [Key]
    public long MaXuLy
    {
        get; set;
    }
    public int MaLo
    {
        get; set;
    }
    public int SoLuong
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string HinhThucXuLy { get; set; } = "";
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
    public DateTime ThoiGianPhatHien
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianXuLy
    {
        get; set;
    }
}

