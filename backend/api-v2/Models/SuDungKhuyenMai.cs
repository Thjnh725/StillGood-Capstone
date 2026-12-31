using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("SuDungKhuyenMai", Schema = "dbo")]
public sealed class SuDungKhuyenMai
{
    [Key]
    public long MaSuDung { get; set; }
    public int MaKhuyenMai { get; set; }
    public int MaNguoiMua { get; set; }
    public int MaDonHang { get; set; }
    // Nhóm các dòng thuộc cùng 1 lượt đặt hàng (1 mã SAN có thể giảm giá
    // nhiều đơn/cửa hàng trong cùng 1 lượt) — dùng để đếm MoiNguoiToiDa
    // đúng là "1 lượt dùng", không phải "1 dòng".
    public Guid? MaNhomDonHang { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTienGiam { get; set; }
    // Snapshot ai chịu: SoTienGiamNguoiBan + SoTienGiamSan = SoTienGiam. Không bao giờ tính lại
    // sau khi tạo, kể cả khi seller sửa khuyến mãi.
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTienGiamNguoiBan { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTienGiamSan { get; set; }
    // Phí vận chuyển mã FREESHIP gánh trên đơn này. Tách khỏi SoTienGiam* (chỉ là giảm tiền hàng) để settlement/hoàn tiền không đổi.
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTienGiamPhiVanChuyen { get; set; }
    // RESERVED (đơn MoMo chờ thanh toán) -> USED | RELEASED. Đơn COD vào thẳng USED.
    [MaxLength(10)]
    [Required]
    public string TrangThai { get; set; } = "USED";
    [Column(TypeName = "datetime2(0)")]
    public DateTime? CapNhatLuc { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
