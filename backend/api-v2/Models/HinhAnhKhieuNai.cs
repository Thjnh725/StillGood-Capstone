using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("HinhAnhKhieuNai", Schema = "dbo")]
public sealed class HinhAnhKhieuNai
{
    [Key]
    public int MaHinhAnh
    {
        get; set;
    }
    public int MaKhieuNai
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
    // BUYER hoặc SELLER: ai tải tệp lên (người bán đính kèm khi phản hồi/kháng nghị).
    [MaxLength(10)]
    [Required]
    public string NguoiTaiLen { get; set; } = "BUYER";
}

