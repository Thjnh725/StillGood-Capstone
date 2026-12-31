using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("NhanVien", Schema = "dbo")]
public sealed class NhanVien
{
    [Key]
    public int MaNhanVien
    {
        get; set;
    }
    public int MaQuyenHeThong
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
    public string? SDT
    {
        get; set;
    }
    [MaxLength(50)]
    [Required]
    public string TaiKhoan { get; set; } = "";
    [JsonIgnore]
    [MaxLength(255)]
    [Required]
    public string MatKhauHash { get; set; } = "";
    [MaxLength(20)]
    public string? CCCD
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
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

