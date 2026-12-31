using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Sổ cái chỉ ghi thêm của Ví StillGood người mua. Mỗi lần số dư đổi đều có đúng một dòng ở đây, ghi cùng
// transaction với việc cập nhật ViNguoiMua. SoTien > 0 là tiền vào ví, < 0 là tiền ra khỏi ví.
// Chỉ mục duy nhất theo (MaHoanTien, LoaiBut) và (MaNhomDonHang, LoaiBut) chặn cộng/trừ hai lần cho cùng một sự kiện.
[Table("SoCaiViNguoiMua", Schema = "dbo")]
public sealed class SoCaiViNguoiMua
{
    public const string HoanTienKhieuNai = "HOAN_TIEN_KHIEU_NAI";
    public const string ThanhToanDonHang = "THANH_TOAN_DON_HANG";

    [Key]
    public long MaButToan { get; set; }
    public int MaNguoiMua { get; set; }
    [MaxLength(30)]
    [Required]
    public string LoaiBut { get; set; } = "";
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoTien { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal SoDuSau { get; set; }
    public int? MaDonHang { get; set; }
    public Guid? MaNhomDonHang { get; set; }
    public long? MaHoanTien { get; set; }
    public int? MaKhieuNai { get; set; }
    [MaxLength(500)]
    public string? GhiChu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
