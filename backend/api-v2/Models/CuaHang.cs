using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("CuaHang", Schema = "dbo")]
public sealed class CuaHang
{
    [Key]
    public int MaCuaHang
    {
        get; set;
    }
    public int MaNguoiBan
    {
        get; set;
    }
    [MaxLength(150)]
    [Required]
    public string TenCuaHang { get; set; } = "";
    [MaxLength(2000)]
    public string? MoTa
    {
        get; set;
    }
    [MaxLength(500)]
    public string? HinhAnh
    {
        get; set;
    }
    [MaxLength(255)]
    [Required]
    public string DiaChi { get; set; } = "";
    [MaxLength(20)]
    public string? Hotline
    {
        get; set;
    }
    [MaxLength(100)]
    public string? GioLamViec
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
    [MaxLength(30)]
    [Required]
    public string MaSoThue { get; set; } = "";
    [MaxLength(20)]
    public string? LoaiHinhKinhDoanh
    {
        get; set;
    }
    [MaxLength(500)]
    public string? HinhAnhGiayPhep
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThaiHoatDong { get; set; } = "";
    [MaxLength(30)]
    [Required]
    public string TrangThaiXetDuyet { get; set; } = "";
    public int? MaNhanVienXetDuyet
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayDangKy { get; set; } = DateTime.UtcNow;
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
    // Vi phạm, chế tài — FINANCE_AND_DISPUTES_SPEC.md §5. Changed only via an
    // explicit admin action (ViolationService.Apply/Unlock), never
    // automatically.
    public byte MucViPham { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? KhoaDen
    {
        get; set;
    }
    // Lúc cửa hàng bị khóa gần nhất; số khiếu nại tính lại từ mốc này sau khi mở khóa.
    [Column(TypeName = "datetime2(0)")]
    public DateTime? KhoaTuLuc
    {
        get; set;
    }
    public byte SoLanTamKhoa { get; set; }
    [MaxLength(500)]
    public string? LyDoKhoa
    {
        get; set;
    }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

