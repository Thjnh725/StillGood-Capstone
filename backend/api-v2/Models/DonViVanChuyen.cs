using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DonViVanChuyen", Schema = "dbo")]
public sealed class DonViVanChuyen
{
    [Key]
    public int MaDVVC
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string MaDonVi { get; set; } = "";
    [MaxLength(100)]
    [Required]
    public string TenDVVC { get; set; } = "";
    public bool LaDonViNoiBo
    {
        get; set;
    }
    [Column(TypeName = "decimal(5,2)")]
    public decimal? TyLeGiaoThanhCong
    {
        get; set;
    }
    [MaxLength(20)]
    [Required]
    public string TrangThai { get; set; } = "";
    // Comma-separated Tỉnh/Thành phố names this carrier serves; null = serves
    // everywhere. Matched by substring against the order's delivery address.
    [MaxLength(400)]
    public string? KhuVucPhucVu
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal? CuocCoBan
    {
        get; set;
    }
    public int UuTien { get; set; } = 100;
}

