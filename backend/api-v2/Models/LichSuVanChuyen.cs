using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("LichSuVanChuyen", Schema = "dbo")]
public sealed class LichSuVanChuyen
{
    [Key]
    public long MaLichSuVanChuyen
    {
        get; set;
    }
    public int MaDonHang
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
    [MaxLength(255)]
    public string? ViTri
    {
        get; set;
    }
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
    [MaxLength(500)]
    public string? GhiChu
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
    // Idempotency key of the event that produced this row (unique): the same event is never recorded twice.
    public Guid? MaSuKien { get; set; }
    [MaxLength(30)]
    public string? TrangThaiCu { get; set; }
    // SYSTEM | SELLER | SHIPPER | BUYER | ADMIN | CARRIER | SIMULATOR
    [MaxLength(20)]
    public string? LoaiNguoiThucHien { get; set; }
    public int? MaNguoiThucHien { get; set; }
    public long? MaLanGiao { get; set; }
    [MaxLength(30)]
    public string? MaLyDo { get; set; }
}

