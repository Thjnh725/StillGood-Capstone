using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("DonHang", Schema = "dbo")]
public sealed class DonHang
{
    [Key]
    public int MaDonHang
    {
        get; set;
    }
    public Guid MaNhomDonHang
    {
        get; set;
    }
    public int MaNguoiMua
    {
        get; set;
    }
    public int MaCuaHang
    {
        get; set;
    }
    public int? MaDiaChiNguon
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string LoaiNhanHang { get; set; } = "";
    [MaxLength(100)]
    [Required]
    public string TenNguoiNhan { get; set; } = "";
    [MaxLength(15)]
    [Required]
    public string SDTNguoiNhan { get; set; } = "";
    [MaxLength(500)]
    public string? DiaChiNhan
    {
        get; set;
    }
    [Column(TypeName = "decimal(10,7)")]
    public decimal? KinhDoNhan
    {
        get; set;
    }
    [Column(TypeName = "decimal(10,7)")]
    public decimal? ViDoNhan
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal TienHang
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal PhiVanChuyen
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiamGia
    {
        get; set;
    }
    // Tách GiamGia theo nguồn tài trợ (GiamGiaNguoiBan + GiamGiaSan = GiamGia). Đây là snapshot tài
    // chính của đơn: settlement/hoàn tiền đọc từ đây, không suy đoán lại từ voucher.
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiamGiaNguoiBan { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiamGiaSan { get; set; }
    // Phí vận chuyển sàn đã gánh (mã FREESHIP). PhiVanChuyen là số khách TRẢ (đã trừ khoản này) nên các ràng buộc
    // tiền của đơn không đổi; phí đầy đủ của hãng vận chuyển nằm ở DonGiaoTanNoi.PhiVanChuyen.
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiamPhiVanChuyen { get; set; }
    [Column(TypeName = "decimal(18,2)")]
    public decimal TongTien
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThaiDonHang { get; set; } = "";
    [MaxLength(30)]
    [Required]
    public string TrangThaiThanhToan { get; set; } = "";
    [Column(TypeName = "datetime2(0)")]
    public DateTime NgayDatHang { get; set; } = DateTime.UtcNow;
    [MaxLength(500)]
    public string? GhiChu
    {
        get; set;
    }
    [Column(TypeName = "datetime2(0)")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    [Column(TypeName = "datetime2(0)")]
    public DateTime? UpdatedAt
    {
        get; set;
    }
    [Timestamp, JsonIgnore]
    public byte[] RowVersion { get; set; } = [];
}

