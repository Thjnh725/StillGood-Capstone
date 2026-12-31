using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace StillGood.Api.V2.Models;

[Table("KhuyenMai", Schema = "dbo")]
public sealed class KhuyenMai
{
    [Key]
    public int MaKhuyenMai { get; set; }
    [MaxLength(30)]
    [Required]
    public string Ma { get; set; } = "";
    [MaxLength(100)]
    public string? TenChuongTrinh { get; set; }
    [MaxLength(255)]
    public string? MoTa { get; set; }
    [MaxLength(100)]
    public string? NhomHanSuDung { get; set; }
    // SAN (toàn sàn, admin tạo) | CUA_HANG (riêng 1 cửa hàng, seller tạo)
    [MaxLength(10)]
    [Required]
    public string PhamVi { get; set; } = "";
    public int? MaCuaHang { get; set; }
    // GIAM_GIA: giảm tiền hàng (mặc định) | FREESHIP: gánh một phần phí vận chuyển. FREESHIP luôn là mã sàn;
    // LoaiGiam/GiaTri/GiamToiDa khi đó nói về phí vận chuyển được gánh.
    [MaxLength(12)]
    [Required]
    public string LoaiUuDai { get; set; } = "GIAM_GIA";
    // PHAN_TRAM (0-100) | SO_TIEN (VND)
    // Ai chịu tiền giảm. Server tự suy ra từ vai trò người tạo, không bao giờ nhận từ client:
    // CUA_HANG => SELLER, SAN => PLATFORM. SHARED dành cho tương lai (chia theo TyLeNguoiBanChiu).
    [MaxLength(10)]
    [Required]
    public string NguonTaiTro { get; set; } = "SELLER";
    // Phần trăm (0-100) khoản giảm do người bán chịu. SELLER = 100, PLATFORM = 0.
    [Column(TypeName = "decimal(5,2)")]
    public decimal TyLeNguoiBanChiu { get; set; } = 100;
    [MaxLength(10)]
    [Required]
    public string LoaiGiam { get; set; } = "";
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiaTri { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal? GiamToiDa { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal DonToiThieu { get; set; }
    // Tổng lượt cho phép. Một lượt = một lần checkout (một nhóm đơn), không phải một dòng đơn.
    public int? SoLuong { get; set; }
    // Lượt đã được xác nhận dùng (đơn COD đã tạo, hoặc MoMo đã thanh toán).
    public int SoLuongDaDung { get; set; }
    // Lượt đang giữ chỗ cho đơn MoMo chưa thanh toán. Trả lại nếu thanh toán thất bại/hết hạn/hủy đơn.
    public int SoLuongDangGiu { get; set; }
    public int MoiNguoiToiDa { get; set; } = 1;
    [Column(TypeName = "datetime2(0)")]
    public DateTime HieuLucTu { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime HieuLucDen { get; set; }
    [MaxLength(20)]
    [Required]
    public string TrangThai { get; set; } = "ACTIVE";
    [MaxLength(10)]
    [Required]
    public string MaNguoiTaoLoai { get; set; } = "";
    public int MaNguoiTao { get; set; }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
