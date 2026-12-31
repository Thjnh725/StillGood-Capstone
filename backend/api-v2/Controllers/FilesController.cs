using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.Integrations.AzureStorage;

namespace StillGood.Api.V2.Controllers;

[ApiController, Route("api/files")]
public sealed class FilesController(IAzureImageStorage storage, V2DbContext db, IConfiguration? configuration = null) : ApiControllerBase
{
    [HttpPost("images"), Authorize, RequestSizeLimit(31 * 1024 * 1024)]
    [Consumes("multipart/form-data")]
    public async Task<object> Image(IFormFile file, CancellationToken ct, [FromQuery] bool isPrivate = false)
    {
        await using var stream = file.OpenReadStream();
        return await storage.UploadImage(Actor, stream, file.Length, ct, isPrivate);
    }

    [HttpGet("images/{*key}"), HttpGet("/uploads/{*key}"), AllowAnonymous]
    public async Task<IActionResult> GetImage(string key, [FromQuery] bool? redirect, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(key)) return BadRequest("Tên tệp không hợp lệ.");
        var normalizedKey = AzureStorageSettings.ExtractBlobKey(key);
        if (!AcceptedKey(normalizedKey))
            return BadRequest("Tên tệp không hợp lệ.");

        // Bằng chứng giao hàng (POD) bắt buộc phải đọc qua /api/shipping/proofs/{id}
        if (AzureStorageSettings.IsProofKey(normalizedKey) || normalizedKey.StartsWith("pod/", StringComparison.OrdinalIgnoreCase))
            return StatusCode(403, new { error = "Bằng chứng giao hàng phải được truy cập qua endpoint /api/shipping/proofs/{id}." });

        // Kiểm tra xem đây có phải là tài liệu / ảnh riêng tư cần kiểm tra quyền truy cập không
        var isPrivate = await IsPrivateDocument(normalizedKey, ct);
        if (isPrivate)
        {
            var allowed = await CheckPrivateAccess(normalizedKey, ct);
            if (!allowed)
            {
                if (User.Identity?.IsAuthenticated != true)
                    return Unauthorized(new { error = "Cần đăng nhập để xem tài liệu này." });
                return StatusCode(403, new { error = "Bạn không có quyền truy cập tài liệu này." });
            }
        }

        Response.Headers.CacheControl = isPrivate ? "private, no-store" : "public, max-age=86400, stale-while-revalidate=3600";
        Response.Headers["X-Content-Type-Options"] = "nosniff";

        // Hybrid Image Delivery: Chỉ khi là ảnh công khai an toàn (IsSafePublicAsset) và Direct Delivery được bật
        // mới được phép redirect sang CDN. Tuân thủ nguyên tắc Fail Closed.
        if (!isPrivate && AzureStorageSettings.IsSafePublicAsset(normalizedKey)
            && configuration != null && AzureStorageSettings.IsDirectDeliveryEnabled(configuration))
        {
            var directUrl = AzureStorageSettings.GetDirectDeliveryUrl(configuration, normalizedKey);
            if (!string.IsNullOrWhiteSpace(directUrl))
            {
                return Redirect(directUrl);
            }
        }

        if (redirect == true && (isPrivate || AzureStorageSettings.IsSafePublicAsset(normalizedKey)))
        {
            var sasUrl = await storage.GetShortLivedReadUrl(normalizedKey, TimeSpan.FromMinutes(30), ct);
            if (!string.IsNullOrWhiteSpace(sasUrl) && sasUrl.Contains('?'))
            {
                Response.Headers.CacheControl = "private, no-store";
                return Redirect(sasUrl);
            }
        }

        var stream = await storage.OpenRead(normalizedKey, ct);
        if (stream == null) return NotFound(new { error = "Không tìm thấy tệp ảnh." });

        var mime = GetMimeType(normalizedKey);
        return File(stream, mime);
    }

    [HttpGet("read-url"), Authorize]
    public async Task<object> GetReadUrl([FromQuery] string key, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(key)) throw new ApiException(400, "Tên tệp không hợp lệ.");
        var normalizedKey = AzureStorageSettings.ExtractBlobKey(key);
        if (!AcceptedKey(normalizedKey))
            throw new ApiException(400, "Tên tệp không hợp lệ.");

        if (AzureStorageSettings.IsProofKey(normalizedKey) || normalizedKey.StartsWith("pod/", StringComparison.OrdinalIgnoreCase))
            throw new ApiException(403, "Bằng chứng giao hàng phải được truy cập qua endpoint /api/shipping/proofs/{id}.");

        var isPrivate = await IsPrivateDocument(normalizedKey, ct);
        if (isPrivate)
        {
            var allowed = await CheckPrivateAccess(normalizedKey, ct);
            Guard.Require(allowed, "Bạn không có quyền truy cập tài liệu này.", 403);
        }

        if (!isPrivate && configuration != null && AzureStorageSettings.IsDirectDeliveryEnabled(configuration))
        {
            var directUrl = AzureStorageSettings.GetDirectDeliveryUrl(configuration, normalizedKey);
            if (!string.IsNullOrWhiteSpace(directUrl))
            {
                Response.Headers.CacheControl = "public, max-age=86400, stale-while-revalidate=3600";
                return new
                {
                    url = directUrl,
                    blobName = normalizedKey,
                    expiresAt = (DateTime?)null
                };
            }
        }

        var expires = DateTime.UtcNow.AddMinutes(30);
        var url = await storage.GetShortLivedReadUrl(normalizedKey, TimeSpan.FromMinutes(30), ct);
        Response.Headers.CacheControl = "private, no-store";
        return new
        {
            url,
            blobName = normalizedKey,
            expiresAt = expires
        };
    }

    private async Task<bool> IsPrivateDocument(string key, CancellationToken ct)
    {
        if (key.StartsWith("private/", StringComparison.OrdinalIgnoreCase)) return true;
        if (db == null) return false;
        try
        {
            // One existence query across all sensitive reference types. Keep substring semantics for legacy URLs.
            return await db.HoanTien.Where(r => r.ChungTuUrl != null && r.ChungTuUrl.Contains(key)).Select(r => 1)
                .Concat(db.CuaHang.Where(s => s.HinhAnhGiayPhep != null && s.HinhAnhGiayPhep.Contains(key)).Select(s => 1))
                .Concat(db.NguoiBan.Where(b => (b.AnhCCCDMatTruoc != null && b.AnhCCCDMatTruoc.Contains(key))
                    || (b.AnhCCCDMatSau != null && b.AnhCCCDMatSau.Contains(key))).Select(b => 1))
                .Concat(db.HinhAnhKhieuNai.Where(h => h.Url.Contains(key)).Select(h => 1))
                .Concat(db.KhieuNai.Where(k => k.DoiHangXacMinhUrl != null && k.DoiHangXacMinhUrl.Contains(key)).Select(k => 1))
                .AnyAsync(ct);
        }
        catch (Exception)
        {
            // Fail Closed: Nếu cơ sở dữ liệu gặp lỗi hoặc không khả dụng,
            // và key thuộc nhóm người dùng (seller/buyer/admin/staff/shipper),
            // xem như là tài liệu nhạy cảm để không bao giờ bị phát tán nhầm sang CDN hoặc mở ẩn danh.
            if (key.StartsWith("seller/", StringComparison.OrdinalIgnoreCase) ||
                key.StartsWith("buyer/", StringComparison.OrdinalIgnoreCase) ||
                key.StartsWith("admin/", StringComparison.OrdinalIgnoreCase) ||
                key.StartsWith("staff/", StringComparison.OrdinalIgnoreCase) ||
                key.StartsWith("shipper/", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
            throw;
        }
    }

    private bool AcceptedKey(string key) => AzureStorageSettings.ValidKey(key)
        || (storage.Provider == "LOCAL" && AzureStorageSettings.IsLegacyLocalKey(key));

    private async Task<bool> CheckPrivateAccess(string key, CancellationToken ct)
    {
        if (User.Identity?.IsAuthenticated != true) return false;
        var actor = Actor;
        if (actor.Role is "Admin" or "Staff") return true;
        if (key.StartsWith($"private/{actor.Role.ToLowerInvariant()}/{actor.Id}/", StringComparison.OrdinalIgnoreCase)) return true;
        if (db == null) return false;
        if (actor.Role == "Buyer" && await (from r in db.HoanTien.AsNoTracking()
            join payment in db.GiaoDichThanhToan.AsNoTracking() on r.MaGiaoDich equals payment.MaGiaoDich
            join groupOrder in db.NhomDonHang.AsNoTracking() on payment.MaNhomDonHang equals groupOrder.MaNhomDonHang
            where r.ChungTuUrl != null && r.ChungTuUrl.Contains(key) && groupOrder.MaNguoiMua == actor.Id
            select r.MaHoanTien).AnyAsync(ct)) return true;

        // 1. Giấy phép kinh doanh cửa hàng: chỉ Admin/Staff hoặc chính người bán sở hữu cửa hàng
        var storeOwnerId = await db.CuaHang.AsNoTracking()
            .Where(s => s.HinhAnhGiayPhep != null && s.HinhAnhGiayPhep.Contains(key))
            .Select(s => (int?)s.MaNguoiBan)
            .FirstOrDefaultAsync(ct);
        if (storeOwnerId.HasValue)
            return actor.Role == "Seller" && actor.Id == storeOwnerId.Value;

        // 2. CCCD người bán: chỉ Admin/Staff hoặc chính người bán
        var sellerId = await db.NguoiBan.AsNoTracking()
            .Where(b => (b.AnhCCCDMatTruoc != null && b.AnhCCCDMatTruoc.Contains(key))
                     || (b.AnhCCCDMatSau != null && b.AnhCCCDMatSau.Contains(key)))
            .Select(b => (int?)b.MaNguoiBan)
            .FirstOrDefaultAsync(ct);
        if (sellerId.HasValue)
            return actor.Role == "Seller" && actor.Id == sellerId.Value;

        // 3. Ảnh khiếu nại: chỉ Admin/Staff, Người mua khiếu nại, hoặc Người bán của cửa hàng bị khiếu nại
        var complaintInfo = await (from h in db.HinhAnhKhieuNai.AsNoTracking()
                                   where h.Url.Contains(key)
                                   join c in db.KhieuNai.AsNoTracking() on h.MaKhieuNai equals c.MaKhieuNai
                                   join line in db.ChiTietDonHang.AsNoTracking() on c.MaChiTietDonHang equals line.MaChiTietDonHang
                                   join o in db.DonHang.AsNoTracking() on line.MaDonHang equals o.MaDonHang
                                   join s in db.CuaHang.AsNoTracking() on o.MaCuaHang equals s.MaCuaHang
                                   select new { c.MaNguoiMua, s.MaNguoiBan }).FirstOrDefaultAsync(ct);

        if (complaintInfo != null)
        {
            if (actor.Role == "Buyer" && actor.Id == complaintInfo.MaNguoiMua) return true;
            if (actor.Role == "Seller" && actor.Id == complaintInfo.MaNguoiBan) return true;
            return false;
        }

        var exchangeInfo = await (from c in db.KhieuNai.AsNoTracking()
                                  where c.DoiHangXacMinhUrl != null && c.DoiHangXacMinhUrl.Contains(key)
                                  join line in db.ChiTietDonHang.AsNoTracking() on c.MaChiTietDonHang equals line.MaChiTietDonHang
                                  join o in db.DonHang.AsNoTracking() on line.MaDonHang equals o.MaDonHang
                                  join s in db.CuaHang.AsNoTracking() on o.MaCuaHang equals s.MaCuaHang
                                  select new { c.MaNguoiMua, s.MaNguoiBan }).FirstOrDefaultAsync(ct);

        if (exchangeInfo != null)
        {
            if (actor.Role == "Buyer" && actor.Id == exchangeInfo.MaNguoiMua) return true;
            if (actor.Role == "Seller" && actor.Id == exchangeInfo.MaNguoiBan) return true;
            return false;
        }

        if (key.StartsWith($"private/{actor.Role.ToLowerInvariant()}/{actor.Id}/", StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    private static string GetMimeType(string key)
    {
        var lower = key.ToLowerInvariant();
        if (lower.EndsWith(".jpg") || lower.EndsWith(".jpeg")) return "image/jpeg";
        if (lower.EndsWith(".png")) return "image/png";
        if (lower.EndsWith(".gif")) return "image/gif";
        if (lower.EndsWith(".webp")) return "image/webp";
        if (lower.EndsWith(".mp4")) return "video/mp4";
        if (lower.EndsWith(".webm")) return "video/webm";
        return "application/octet-stream";
    }
}
