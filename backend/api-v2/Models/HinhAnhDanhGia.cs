using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("HinhAnhDanhGia", Schema = "dbo")]
public sealed class HinhAnhDanhGia
{
    [Key]
    public int MaHinhAnh
    {
        get; set;
    }
    public int MaDanhGia
    {
        get; set;
    }
    [MaxLength(500)]
    [Required]
    public string Url { get; set; } = "";
    public byte ThuTu
    {
        get; set;
    }
    [MaxLength(10)]
    [Required]
    public string LoaiMedia { get; set; } = "IMAGE";
}

