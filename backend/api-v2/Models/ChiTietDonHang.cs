using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("ChiTietDonHang", Schema = "dbo")]
public sealed class ChiTietDonHang
{
    [Key]
    public int MaChiTietDonHang
    {
        get; set;
    }
    public int MaDonHang
    {
        get; set;
    }
    public int MaLo
    {
        get; set;
    }
    [MaxLength(30)]
    public string? MucDoCanHanLucBan { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HanSuDungLucBan { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? ThoiDiemBan { get; set; }
    [MaxLength(200)]
    [Required]
    public string TenSanPhamSnapshot { get; set; } = "";
    [MaxLength(500)]
    public string? HinhAnhSnapshot
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal DonGiaGoc
    {
        get; set;
    }
    [Column(TypeName = "decimal(5,2)")]
    public decimal PhanTramGiam
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal DonGia
    {
        get; set;
    }
    public int SoLuong
    {
        get; set;
    }
    // Phần giảm giá phân bổ cho cả dòng (không phải mỗi đơn vị). Tổng các dòng = DonHang.GiamGia*.
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiamGiaNguoiBan { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiamGiaSan { get; set; }
    [DatabaseGenerated(DatabaseGeneratedOption.Computed)]
    [Column(TypeName = "decimal(18,2)")]
    public decimal ThanhTien
    {
        get; set;
    }
}

