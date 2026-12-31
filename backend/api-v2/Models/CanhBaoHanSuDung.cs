using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("CanhBaoHanSuDung", Schema = "dbo")]
public sealed class CanhBaoHanSuDung
{
    [Key]
    public long MaCanhBao
    {
        get; set;
    }
    public int MaLo
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string LoaiCanhBao { get; set; } = "";
    public int? SoNgayConLai
    {
        get; set;
    }
    [MaxLength(500)]
    [Required]
    public string NoiDung { get; set; } = "";
    public bool DaDoc
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}

