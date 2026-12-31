using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DanhGiaSanPham", Schema = "dbo")]
public sealed class DanhGiaSanPham
{
    [Key]
    public int MaDanhGia
    {
        get; set;
    }
    public int MaChiTietDonHang
    {
        get; set;
    }
    public int MaNguoiMua
    {
        get; set;
    }
    public byte SoSao
    {
        get; set;
    }
    [MaxLength(150)]
    public string? TieuDe
    {
        get; set;
    }
    [MaxLength(2000)]
    public string? NoiDung
    {
        get; set;
    }
    [MaxLength(100)]
    public string? TagPhanLoai
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? UpdatedAt
    {
        get; set;
    }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

