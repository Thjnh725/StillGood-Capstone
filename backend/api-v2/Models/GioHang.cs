using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("GioHang", Schema = "dbo")]
public sealed class GioHang
{
    [Key]
    public int MaGioHang
    {
        get; set;
    }
    public int MaNguoiMua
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

