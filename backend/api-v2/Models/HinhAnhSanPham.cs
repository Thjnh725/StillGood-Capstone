using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Extra gallery photos. SanPham.HinhAnh stays the cover photo used
// everywhere a single thumbnail is needed (cards, order snapshots);
// this table only adds more photos for the product detail gallery.
[Table("HinhAnhSanPham", Schema = "dbo")]
public sealed class HinhAnhSanPham
{
    [Key]
    public int MaHinhAnh
    {
        get; set;
    }
    public int MaSanPham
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
}
