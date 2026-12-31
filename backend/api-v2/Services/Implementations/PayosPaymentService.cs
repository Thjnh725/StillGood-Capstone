using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using System.Globalization;
using System.Text.Json;
using StillGood.Api.V2.Integrations.PayOS;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class PayosPaymentService(IPayosGateway gateway, PayosSettings settings, V2DbContext db,
    INotificationService notifications, IVoucherService vouchers, IOrderService orderService, IHostEnvironment env) : IPayosPaymentService
{
    public static bool IsPayos(GiaoDichThanhToan p) => p.PhuongThuc == "BANK_TRANSFER" && long.TryParse(p.MaDonHangDoiTac, out var code) && code > 0;
    public static string Text(JsonElement d, string key) => d.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
    public static long Number(JsonElement d, string key) => d.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var n) ? n : -1;
    private Task<GiaoDichThanhToan?> Lock(Guid group, CancellationToken ct) => db.LockOnlinePayment(group, ct);
    private async Task<GiaoDichThanhToan> Owned(Guid group, int buyer, CancellationToken ct)
    {
        Guard.Require(await db.NhomDonHang.AnyAsync(g => g.MaNhomDonHang == group && g.MaNguoiMua == buyer, ct), "Không tìm thấy nhóm đơn hàng.", 404);
        var p = await db.GiaoDichThanhToan.AsNoTracking().SingleOrDefaultAsync(x => x.MaNhomDonHang == group && x.PhuongThuc == "BANK_TRANSFER", ct);
        Guard.Require(p != null && IsPayos(p), "Đơn hàng không sử dụng payOS.", 409);
        return p!;
    }
    public static string CheckoutUrl(JsonElement link)
    {
        var id = Text(link, "paymentLinkId");
        if (id.Length == 0) id = Text(link, "id");
        Guard.Require(id.Length is > 0 and <= 100 && id.All(c => char.IsAsciiLetterOrDigit(c) || c == '-'), "Link payOS không hợp lệ.", 502);
        var url = Text(link, "checkoutUrl");
        if (url.Length == 0) url = "https://pay.payos.vn/web/" + id;
        Guard.Require(Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == "https" && uri.Host == "pay.payos.vn" && string.IsNullOrEmpty(uri.UserInfo) && uri.IsDefaultPort, "URL payOS không hợp lệ.", 502);
        return url;
    }
    private string Redirect(string key, Guid group) =>
        BuildRedirectUrl(settings.Read(key), group, env.IsDevelopment());

    public static string BuildRedirectUrl(string url, Guid group, bool allowLoopbackHttp)
    {
        var ok = Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && string.IsNullOrEmpty(uri.UserInfo)
            && (uri.Scheme == Uri.UriSchemeHttps
                || (allowLoopbackHttp && uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback));
        Guard.Require(ok, "Cấu hình URL payOS không hợp lệ.", 503);
        // Return only navigates to the order list; it never marks a payment as paid.
        return uri!.GetLeftPart(UriPartial.Authority) + "/don-hang?payosGroup=" + group;
    }
    private static object Result(GiaoDichThanhToan p) => new { p.MaGiaoDich, p.PayUrl, checkoutUrl = p.PayUrl, status = p.TrangThai, orderCode = p.MaDonHangDoiTac };
    public async Task<object> Create(Guid groupId, int buyerId, CancellationToken ct)
    {
        settings.RequireConfigured();
        await Owned(groupId, buyerId, ct);
        Guid token;
        GiaoDichThanhToan p;
        await using (var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct))
        {
            p = await Lock(groupId, ct) ?? throw new ApiException(404, "Không tìm thấy giao dịch.");
            Guard.Require(IsPayos(p), "Đơn hàng không sử dụng payOS.", 409);
            if (p.TrangThai == "PAID") return Result(p);
            await Pending(p, ct);
            if (p.PayUrl != null) return Result(p);
            Guard.Require(p.KhoiTaoDen == null || p.KhoiTaoDen <= DateTime.UtcNow, "Đang tạo link payOS. Hãy thử lại sau ít giây.", 409);
            token = Guid.NewGuid();
            p.KhoiTaoToken = token;
            p.KhoiTaoDen = DateTime.UtcNow.AddSeconds(60);
            p.SoLanKhoiTao++;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        var code = long.Parse(p.MaDonHangDoiTac, CultureInfo.InvariantCulture);
        JsonElement link;
        try { link = await gateway.Get(code, ct); }
        catch (ApiException ex) when (ex.Status == 502)
        {
            link = await gateway.Create(code, checked((long)p.SoTien), Redirect("ReturnUrl", groupId), Redirect("CancelUrl", groupId), p.ThoiGianHetHan!.Value, ct);
        }
        Validate(link, p, false);
        var url = CheckoutUrl(link);
        var linkId = Text(link, "paymentLinkId");
        if (linkId.Length == 0) linkId = Text(link, "id");
        db.ChangeTracker.Clear();
        await using (var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct))
        {
            p = await Lock(groupId, ct) ?? throw new ApiException(404, "Không tìm thấy giao dịch.");
            if (p.TrangThai == "PAID") return Result(p);
            Guard.Require(p.KhoiTaoToken == token, "Yêu cầu tạo link đã thay đổi. Hãy thử lại.", 409);
            await Pending(p, ct);
            var metadata = Metadata(p);
            metadata["paymentLinkId"] = JsonSerializer.SerializeToElement(linkId);
            p.RawResponse = JsonSerializer.Serialize(metadata);
            p.PayUrl = url;
            p.KhoiTaoToken = null;
            p.KhoiTaoDen = null;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        return Result(p);
    }
    private async Task Pending(GiaoDichThanhToan p, CancellationToken ct)
    {
        Guard.Require(p.TrangThai == "PENDING" && p.ThoiGianHetHan > DateTime.UtcNow, "Giao dịch không còn chờ thanh toán.", 409);
        var group = await db.NhomDonHang.SingleAsync(g => g.MaNhomDonHang == p.MaNhomDonHang, ct);
        var orders = await db.DonHang.Where(o => o.MaNhomDonHang == p.MaNhomDonHang).ToListAsync(ct);
        Guard.Require(orders.Count > 0 && orders.All(o => o.TrangThaiDonHang == "PENDING_PAYMENT") && orders.Sum(o => o.TongTien) == p.SoTien && group.TongThanhToan == p.SoTien, "Nhóm đơn hàng đã thay đổi.", 409);
        var now = DateTime.UtcNow;
        Guard.Require(!await (from d in db.ChiTietDonHang join l in db.LoSanPham on d.MaLo equals l.MaLo
            where db.DonHang.Any(o => o.MaDonHang == d.MaDonHang && o.MaNhomDonHang == p.MaNhomDonHang)
                && (l.HanSuDung <= now || l.LaGiaiCuuTrongNgay && l.ThoiGianGiaiCuuKetThuc <= now)
            select d.MaLo).AnyAsync(ct), "Đơn chứa lô đã hết thời gian bán.", 409);
    }
    private static Dictionary<string, JsonElement> Metadata(GiaoDichThanhToan p) => string.IsNullOrWhiteSpace(p.RawResponse) ? new() : JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(p.RawResponse)!;
    public static void Validate(JsonElement link, GiaoDichThanhToan p, bool paid)
    {
        Guard.Require(Number(link, "orderCode").ToString(CultureInfo.InvariantCulture) == p.MaDonHangDoiTac && Number(link, "amount") == p.SoTien, "Số tiền hoặc mã payOS không khớp.", 409);
        if (paid) Guard.Require(Number(link, "amountPaid") == p.SoTien, "Số tiền payOS đã trả không khớp.", 409);
    }
    public async Task<object> Status(Guid groupId, int buyerId, CancellationToken ct)
    {
        settings.RequireConfigured();
        var p = await Owned(groupId, buyerId, ct);
        if (p.TrangThai == "PAID") return Result(p);
        var link = await gateway.Get(long.Parse(p.MaDonHangDoiTac, CultureInfo.InvariantCulture), ct);
        Validate(link, p, Text(link, "status") == "PAID");
        if (Text(link, "status") == "PAID")
            await Settle(Number(link, "orderCode"), Number(link, "amountPaid"), Text(link, "id"), "PAYOS-" + Text(link, "id"), ct);
        return Result(await Owned(groupId, buyerId, ct));
    }
    public async Task Notify(JsonElement payload, CancellationToken ct)
    {
        settings.RequireConfigured();
        Guard.Require(payload.ValueKind == JsonValueKind.Object && payload.TryGetProperty("data", out _), "Webhook payOS không hợp lệ.");
        var data = payload.GetProperty("data");
        Guard.Require(PayosSignatures.Verify(data, Text(payload, "signature"), settings.Read("ChecksumKey")), "Chữ ký payOS không hợp lệ.", 401);
        if (Text(data, "code") != "00") return;
        Guard.Require(Text(data, "currency") == "VND" && Number(data, "orderCode") > 0 && Number(data, "amount") > 0 && Text(data, "reference").Length is > 0 and <= 100 && Text(data, "paymentLinkId").Length is > 0 and <= 100, "Dữ liệu payOS không hợp lệ.");
        await Settle(Number(data, "orderCode"), Number(data, "amount"), Text(data, "paymentLinkId"), Text(data, "reference"), ct);
    }
}
