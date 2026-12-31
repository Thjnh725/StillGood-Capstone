using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("NhomDonHang", Schema = "dbo")]
public sealed class NhomDonHang
{
    [Key]
    public Guid MaNhomDonHang
    {
        get; set;
    }
    public int MaNguoiMua
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal TongTienHang
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal TongPhiVanChuyen
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal TongGiamGia
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal TongThanhToan
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThaiThanhToan { get; set; } = "";
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

