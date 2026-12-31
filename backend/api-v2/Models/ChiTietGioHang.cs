using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("ChiTietGioHang", Schema = "dbo")]
public sealed class ChiTietGioHang
{
    [Key]
    public int MaChiTietGioHang
    {
        get; set;
    }
    public int MaGioHang
    {
        get; set;
    }
    public int MaLo
    {
        get; set;
    }
    public int SoLuong
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal DonGiaTaiThoiDiemThem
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

