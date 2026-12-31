using System.Globalization;
using System.Text.RegularExpressions;
namespace StillGood.Api.V2.Domain;

// Only a trusted server-side policy matched to this product may authorize DATE_ONLY.
public sealed record LabelExpiryPolicy(int ProductId, string Code, bool AllowsEndOfLabelDay);
public sealed record ExpiryValue(DateTime CutoffUtc, string? Kind, DateOnly? LabelDate, string? PolicyCode)
{
    public static ExpiryValue Resolve(int productId, DateTime legacy, string? kind,
        DateOnly? labelDate, string? instant, LabelExpiryPolicy? policy = null)
    {
        if (kind == null || kind == "LEGACY_INSTANT")
        {
            Guard.Require(labelDate == null && instant == null, "HSD cũ không được kèm dữ liệu ngày hoặc thời điểm mới.");
            Guard.Require(legacy.Kind == DateTimeKind.Utc, "Hạn sử dụng phải có thông tin UTC hợp lệ.");
            return new(legacy, null, null, null);
        }
        if (kind == "DATE_TIME")
        {
            Guard.Require(labelDate == null && instant != null && Regex.IsMatch(instant, @"T.*(Z|[+-]\d{2}:\d{2})$", RegexOptions.IgnoreCase), "HSD có giờ phải có múi giờ rõ ràng (Z hoặc +07:00).");
            Guard.Require(DateTimeOffset.TryParse(instant, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed), "Thời điểm hết hạn không hợp lệ.");
            Guard.Require(parsed.Ticks % TimeSpan.TicksPerSecond == 0, "HSD chỉ hỗ trợ độ chính xác đến giây.");
            return new(parsed.UtcDateTime, kind, null, null);
        }
        Guard.Require(kind == "DATE_ONLY", "Loại hạn sử dụng không hợp lệ.");
        Guard.Require(labelDate.HasValue && instant == null, "Vui lòng nhập ngày trên nhãn, không nhập thời điểm cho HSD chỉ có ngày.");
        Guard.Require(policy is { AllowsEndOfLabelDay: true } && policy.ProductId == productId && !string.IsNullOrWhiteSpace(policy.Code), "Sản phẩm chưa có chính sách xác nhận được sử dụng hết ngày trên nhãn. Chưa thể nhập HSD chỉ có ngày.");
        Guard.Require(labelDate!.Value < DateOnly.MaxValue, "Ngày hết hạn vượt phạm vi hỗ trợ.");
        var cutoff = DateTime.SpecifyKind(labelDate.Value.AddDays(1).ToDateTime(TimeOnly.MinValue).AddHours(-7), DateTimeKind.Utc);
        return new(cutoff, kind, labelDate, policy!.Code);
    }

    public static DateOnly BusinessDate(LoSanPham lot) =>
        lot.LoaiHanSuDung == "DATE_ONLY" && lot.NgayHanSuDungTrenNhan.HasValue && !string.IsNullOrWhiteSpace(lot.MaChinhSachHanSuDung)
            ? lot.NgayHanSuDungTrenNhan.Value : DateOnly.FromDateTime(lot.HanSuDung.AddHours(7));
}
