using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// One delivery attempt. The history of attempts is the source of truth; DonGiaoTanNoi.SoLanGiao is only a counter.
[Table("LanGiaoHang", Schema = "dbo")]
public sealed class LanGiaoHang
{
    [Key]
    public long MaLanGiao { get; set; }
    public int MaDonHang { get; set; }
    public int SoLan { get; set; }
    public int? MaShipper { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime BatDauLuc { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? KetThucLuc { get; set; }
    // IN_PROGRESS | SUCCESS | FAILED
    [MaxLength(20), Required]
    public string KetQua { get; set; } = "IN_PROGRESS";
    // CUSTOMER_UNREACHABLE | CUSTOMER_NOT_HOME | CUSTOMER_RESCHEDULE | CUSTOMER_REJECTED | WRONG_ADDRESS | DELIVERY_ISSUE | OTHER
    [MaxLength(30)]
    public string? MaLyDo { get; set; }
    // Free text written by the shipper. Never exposed to the buyer or the seller.
    [MaxLength(500)]
    public string? GhiChuNoiBo { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime? HenGiaoLaiLuc { get; set; }
}
