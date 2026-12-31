using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

// Where the buyer wants a refund sent. The account number is encrypted; this entity is never serialised to a client.
[Table("ThongTinNganHangHoanTien", Schema = "dbo")]
public sealed class ThongTinNganHangHoanTien
{
    [Key]
    public int MaThongTin { get; set; }
    public int MaKhieuNai { get; set; }
    public int MaNguoiMua { get; set; }
    [MaxLength(100), Required]
    public string TenNganHang { get; set; } = "";
    [MaxLength(500), Required]
    public string SoTaiKhoanMaHoa { get; set; } = "";
    [MaxLength(4), Required]
    public string SoTaiKhoanCuoi { get; set; } = "";
    [MaxLength(100), Required]
    public string TenChuTaiKhoan { get; set; } = "";
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayTao { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayCapNhat { get; set; } = DateTime.UtcNow;
}

// One row for every time staff read a buyer's bank details.
[Table("NhatKyTruyCapNganHang", Schema = "dbo")]
public sealed class NhatKyTruyCapNganHang
{
    [Key]
    public long MaNhatKy { get; set; }
    public int MaKhieuNai { get; set; }
    public int MaNhanVien { get; set; }
    [MaxLength(20), Required]
    public string HanhDong { get; set; } = "XEM";
    [Column(TypeName = "datetime2(0)")]
    public DateTime ThoiGian { get; set; } = DateTime.UtcNow;
}
