using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DanhMuc", Schema = "dbo")]
public sealed class DanhMuc
{
    [Key]
    public int MaDanhMuc
    {
        get; set;
    }
    public int? MaCuaHang
    {
        get; set;
    }
    [MaxLength(100)]
    [Required]
    public string TenDanhMuc { get; set; } = "";
    [MaxLength(500)]
    public string? MoTa
    {
        get; set;
    }
    public bool TrangThai
    {
        get; set;
    }
}

