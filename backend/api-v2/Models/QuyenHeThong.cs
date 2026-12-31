using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("QuyenHeThong", Schema = "dbo")]
public sealed class QuyenHeThong
{
    [Key]
    public int MaQuyenHeThong
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string MaQuyen { get; set; } = "";
    [MaxLength(100)]
    [Required]
    public string TenQuyen { get; set; } = "";
    [MaxLength(500)]
    public string? MoTa
    {
        get; set;
    }
}

