using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Products;

public sealed record ProductRequest([Range(1, int.MaxValue)] int MaDanhMuc, [Range(1, int.MaxValue)] int MaCuaHang,
    [Required, MaxLength(200)] string TenSanPham, [Required, MaxLength(50)] string DonViTinh, [Range(typeof(decimal), "0", "9999999999999999")] decimal GiaGoc,
    [MaxLength(500)] string? HinhAnh = null, [MaxLength(4000)] string? MoTa = null, [MaxLength(80)] string? MaSKU = null, [MaxLength(100)] string? ThuongHieu = null,
    string[]? AnhPhu = null, [Range(1, 30000)] int? TrongLuongGram = null);

