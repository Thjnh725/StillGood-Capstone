namespace StillGood.Api.V2.Domain;

public static class ProductUnits
{
    public static IReadOnlyList<string> All { get; } = Array.AsReadOnly(new[]
        { "gói", "hộp", "chai", "lon", "túi", "lốc", "thùng", "kg", "g", "lít", "ml", "cái", "phần", "khay", "bó", "quả", "hũ", "bịch", "viên" });

    public static string Validate(string? value, string? existing = null)
    {
        Require(!string.IsNullOrWhiteSpace(value), "Vui lòng chọn đơn vị tính.");
        // Preserve an unchanged legacy value only on its own existing product. It is
        // never added to the shared catalog or accepted for a new/different product.
        if (existing != null && value == existing) return existing;
        var canonical = All.FirstOrDefault(unit => string.Equals(unit, value!.Trim(), StringComparison.OrdinalIgnoreCase));
        Require(canonical != null, "Đơn vị tính không hợp lệ. Vui lòng chọn từ danh sách có sẵn.");
        return canonical!;
    }
}
