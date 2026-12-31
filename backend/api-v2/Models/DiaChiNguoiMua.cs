using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DiaChiNguoiMua", Schema = "dbo")]
public sealed class DiaChiNguoiMua
{
    [Key]
    public int MaDiaChi
    {
        get; set;
    }
    public int MaNguoiMua
    {
        get; set;
    }
    [MaxLength(500)]
    [Required]
    public string DiaChi { get; set; } = "";
    [Column(TypeName = "decimal(10,7)")]
    public decimal? KinhDo
    {
        get; set;
    }
    [Column(TypeName = "decimal(10,7)")]
    public decimal? ViDo
    {
        get; set;
    }
    [MaxLength(100)]
    [Required]
    public string TenNguoiNhan { get; set; } = "";
    [MaxLength(15)]
    [Required]
    public string SDT { get; set; } = "";
    public bool MacDinh
    {
        get; set;
    }
    [MaxLength(20)]
    [Required]
    public string TrangThai { get; set; } = "";
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? UpdatedAt
    {
        get; set;
    }
}

