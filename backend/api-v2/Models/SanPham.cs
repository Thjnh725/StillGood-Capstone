using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Models;

[Table("SanPham", Schema = "dbo")]
public sealed class SanPham
{
    [Key]
    public int MaSanPham
    {
        get; set;
    }
    public int MaDanhMuc
    {
        get; set;
    }
    public int MaCuaHang
    {
        get; set;
    }
    [MaxLength(80)]
    public string? MaSKU
    {
        get; set;
    }
    [MaxLength(200)]
    [Required]
    public string TenSanPham { get; set; } = "";
    [MaxLength(100)]
    public string? ThuongHieu
    {
        get; set;
    }
    [MaxLength(50)]
    [Required]
    public string DonViTinh { get; set; } = "";
    [MaxLength(4000)]
    public string? MoTa
    {
        get; set;
    }
    [MaxLength(500)]
    public string? HinhAnh
    {
        get; set;
    }
    [Column(TypeName = "decimal(18,2)")]
    public decimal GiaGoc
    {
        get; set;
    }
    public int? TrongLuongGram
    {
        get; set;
    }
    [Column(TypeName = "decimal(3,2)")]
    public decimal DiemDanhGiaTrungBinh
    {
        get; set;
    }
    public int SoLuotDanhGia
    {
        get; set;
    }
    /// <summary>Số lượng đã bán (đơn hoàn thành). Không lưu trong DB, được điền khi trả danh sách.</summary>
    [NotMapped]
    public int SoldCount
    {
        get; set;
    }
    [NotMapped]
    public StillGood.Api.V2.DTOs.Products.CatalogLotSummary? BestLot { get; set; }
    /// <summary>Tên danh mục sản phẩm. Không lưu trong DB, được điền khi trả danh sách/chi tiết
    /// để buyer luôn thấy đúng tên kể cả khi danh mục đó thuộc riêng một cửa hàng (GET
    /// /api/categories chỉ trả danh mục toàn sàn cho buyer, không đủ để tự tra cứu phía client).</summary>
    [NotMapped]
    public string? TenDanhMuc
    {
        get; set;
    }
    /// <summary>Giá bán thấp nhất của các lô đang mở bán còn hạn và còn tồn kho.
    /// Không lưu trong DB, được tính bằng Pricing.Calculate khi trả danh sách.</summary>
    [NotMapped]
    public decimal? GiaHienTai
    {
        get; set;
    }
    /// <summary>Phần trăm giảm giá tương ứng với giá bán thấp nhất của các lô đang mở bán.
    /// Không lưu trong DB, được tính bằng Pricing.Calculate khi trả danh sách.</summary>
    [NotMapped]
    public decimal? PhanTramGiamGia
    {
        get; set;
    }
    /// <summary>Hạn sử dụng gần nhất trong số các lô đang mở bán.
    /// Không lưu trong DB, được điền khi trả danh sách.</summary>
    [NotMapped]
    public DateTime? HanSuDungGanNhat
    {
        get; set;
    }
    [MaxLength(30)]
    [Required]
    public string TrangThai { get; set; } = "";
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

