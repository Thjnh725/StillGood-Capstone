using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DatChoKhungGio", Schema = "dbo")]
[PrimaryKey(nameof(MaKhungGio), nameof(NgayNhan))]
public sealed class DatChoKhungGio
{
    public int MaKhungGio { get; set; }
    public DateOnly NgayNhan { get; set; }
    public int SoChoDaDat { get; set; }
}
