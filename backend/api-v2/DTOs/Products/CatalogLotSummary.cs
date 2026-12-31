namespace StillGood.Api.V2.DTOs.Products;

public sealed record CatalogLotSummary(int MaLo, DateTime HanSuDung, int SoLuongTon,
    decimal Price, decimal Discount, DateTime AvailableUntil,
    string? LoaiHanSuDung = null, DateOnly? NgayHanSuDungTrenNhan = null, string? MaChinhSachHanSuDung = null);
