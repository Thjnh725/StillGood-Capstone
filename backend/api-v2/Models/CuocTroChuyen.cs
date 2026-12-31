using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("CuocTroChuyen", Schema = "dbo")]
public sealed class CuocTroChuyen
{
    [Key]
    public int MaCuocTroChuyen
    {
        get; set;
    }
    public int MaNguoiMua
    {
        get; set;
    }
    public int MaCuaHang
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
