using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("LoSanPham", Schema = "dbo")]
public sealed class LoSanPham
{
    [MaxLength(20)] public string? LoaiHanSuDung { get; set; }
    [Column(TypeName = "date")] public DateOnly? NgayHanSuDungTrenNhan { get; set; }
    [MaxLength(100)] public string? MaChinhSachHanSuDung { get; set; }
    [NotMapped] public string LoaiHanSuDungHieuLuc => LoaiHanSuDung ?? "LEGACY_INSTANT";
    [Key]
    public int MaLo
    {
        get; set;
    }
    public int MaSanPham
    {
        get; set;
    }
    [MaxLength(100)]
    [Required]
    public string MaLoCuaNguoiBan { get; set; } = "";
    [MaxLength(50)]
    [Required]
    public string DonViTinh { get; set; } = "";
    [MaxLength(100)]
    public string? ViTriKho
    {
        get; set;
    }
    [Column(TypeName = "date")]
    public DateTime NgayNhap
    {
        get; set;
    }
    [Column(TypeName = "date")]
    public DateTime? NgaySanXuat
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime HanSuDung
    {
        get; set;
    }
    public int SoLuongNhap
    {
        get; set;
    }
    public int SoLuongTon
    {
        get; set;
    }
    public int SoLuongDaGiu
    {
        get; set;
    }
    [Column(TypeName = "decimal(5,2)")]
    public decimal PhanTramGiamToiThieu
    {
        get; set;
    }
    [Column(TypeName = "decimal(5,2)")]
    public decimal PhanTramGiamToiDa
    {
        get; set;
    }
    [Column(TypeName = "decimal(5,2)")]
    public decimal? PhanTramGiamThuCong
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal? GiaBanThuCong
    {
        get; set;
    }
    public bool TuDongDieuChinhGia
    {
        get; set;
    }
    public bool LaGiaiCuuTrongNgay
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiGianGiaiCuuKetThuc
    {
        get; set;
    }
    [MaxLength(500)]
    public string? HinhAnh
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string MucDoCanHan { get; set; } = "";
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

