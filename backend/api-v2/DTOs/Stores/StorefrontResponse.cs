namespace StillGood.Api.V2.DTOs.Stores;

public sealed record StoreCategoryResponse(int MaDanhMuc, string TenDanhMuc, int SoSanPham);

// Public allowlist: never expose tax IDs, licence images or seller account data.
// TamKhoa: the store is temporarily locked (KhoaDen is when it reopens, null for a permanent lock). Its page stays visible, its products do not.
public sealed record StorefrontResponse(int MaCuaHang, string TenCuaHang, string? MoTa,
    string? HinhAnh, string DiaChi, decimal? ViDo, decimal? KinhDo, DateTime NgayThamGia,
    int SoSanPham, IReadOnlyList<StoreCategoryResponse> DanhMuc, string? Hotline = null, string? GioLamViec = null,
    bool TamKhoa = false, DateTime? KhoaDen = null);
