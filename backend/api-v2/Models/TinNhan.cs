using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("TinNhan", Schema = "dbo")]
public sealed class TinNhan
{
    [Key]
    public int MaTinNhan
    {
        get; set;
    }
    public int MaCuocTroChuyen
    {
        get; set;
    }
    [MaxLength(10)]
    [Required]
    public string NguoiGuiLoai { get; set; } = "";
    public int NguoiGuiId
    {
        get; set;
    }
    [MaxLength(2000)]
    [Required]
    public string NoiDung { get; set; } = "";
    public bool DaDoc { get; set; } = false;
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
