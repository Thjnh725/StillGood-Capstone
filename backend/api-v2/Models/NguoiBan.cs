using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("NguoiBan", Schema = "dbo")]
public sealed class NguoiBan
{
    [Key]
    public int MaNguoiBan
    {
        get; set;
    }
    [MaxLength(100)]
    [Required]
    public string Email { get; set; } = "";
    [MaxLength(100)]
    [Required]
    public string HoVaTen { get; set; } = "";
    [MaxLength(15)]
    [Required]
    public string SDT { get; set; } = "";
    [MaxLength(50)]
    [Required]
    public string TaiKhoan { get; set; } = "";
    [JsonIgnore]
    [MaxLength(255)]
    [Required]
    public string MatKhauHash { get; set; } = "";
    [MaxLength(20)]
    [Required]
    public string CCCD { get; set; } = "";
    [MaxLength(500)]
    public string? AnhCCCDMatTruoc
    {
        get; set;
    }
    [MaxLength(500)]
    public string? AnhCCCDMatSau
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThaiTaiKhoan { get; set; } = "";
    [MaxLength(30)]
    [Required]
    public string TrangThaiXetDuyet { get; set; } = "";
    public int? MaNhanVienXetDuyet
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayGuiXetDuyet { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? NgayXetDuyet
    {
        get; set;
    }
    [MaxLength(500)]
    public string? LyDoTuChoi
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? UpdatedAt
    {
        get; set;
    }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

