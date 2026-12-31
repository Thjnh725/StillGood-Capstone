using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class DeliveryProofService(V2DbContext db, IProofStorage storage, IConfiguration configuration) : IDeliveryProofService
{
    public const int MaxBytes = 5 * 1024 * 1024;
    private const int MaxPerAttempt = 5;

    // Real image signatures; the declared MIME type and the file name are never trusted on their own.
    private static string? Sniff(ReadOnlySpan<byte> b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF)
            return "image/jpeg";
        if (b.Length >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47 && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A)
            return "image/png";
        if (b.Length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P')
            return "image/webp";
        return null;
    }

    private static string Extension(string mime) => mime switch { "image/jpeg" => ".jpg", "image/png" => ".png", _ => ".webp" };

    public async Task<object> Upload(RequestActor actor, string maVanDon, byte[] content, string? declaredContentType, DateTime? capturedAt, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Shipper", "Chỉ shipper được tải ảnh bằng chứng.", 403);
        Guard.Require(content.Length > 0, "Chưa có tệp ảnh.", 400, "EMPTY_FILE");
        Guard.Require(content.Length <= MaxBytes, "Ảnh quá lớn (tối đa 5MB).", 413, "FILE_TOO_LARGE");
        var mime = Sniff(content);
        Guard.Require(mime != null, "Chỉ chấp nhận ảnh JPEG, PNG hoặc WEBP.", 415, "UNSUPPORTED_FILE_TYPE");
        var declared = declaredContentType?.Split(';')[0].Trim().ToLowerInvariant();
        Guard.Require(declared is null or "" or "application/octet-stream" || declared == mime || declared == "image/jpg" && mime == "image/jpeg",
            "Loại tệp khai báo không khớp với nội dung ảnh.", 415, "MIME_MISMATCH");

        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var d = (await db.DonGiaoTanNoi.FromSqlInterpolated($"SELECT * FROM dbo.DonGiaoTanNoi WITH (UPDLOCK, ROWLOCK) WHERE MaVanDon = {maVanDon} AND PhienBanQuyTrinh = 2").ToListAsync(ct)).SingleOrDefault()
            ?? throw new ApiException(404, "Không tìm thấy vận đơn.", "SHIPMENT_NOT_FOUND");
        Guard.Require(d.MaShipper == actor.Id, "Đơn này không được giao cho bạn.", 403, "NOT_ASSIGNED_SHIPPER");
        Guard.Require(d.TrangThaiVanChuyen == ShipmentStatus.OutForDelivery, "Chỉ chụp ảnh bằng chứng khi đang giao hàng.", 409, "ILLEGAL_TRANSITION");
        var attempt = await db.LanGiaoHang.SingleOrDefaultAsync(x => x.MaDonHang == d.MaDonHang && x.KetQua == "IN_PROGRESS", ct)
            ?? throw new ApiException(409, "Không có lần giao nào đang diễn ra.", "NO_ACTIVE_ATTEMPT");

        var sha = Convert.ToHexString(SHA256.HashData(content)).ToLowerInvariant();
        var existing = await db.BangChungGiaoHang.AsNoTracking().FirstOrDefaultAsync(x => x.MaLanGiao == attempt.MaLanGiao && x.Sha256 == sha, ct);
        if (existing != null) {
            await tx.CommitAsync(ct);
            return Describe(existing, duplicate: true);
        }
        Guard.Require(await db.BangChungGiaoHang.CountAsync(x => x.MaLanGiao == attempt.MaLanGiao, ct) < MaxPerAttempt, "Đã đủ số ảnh cho lần giao này.", 409, "TOO_MANY_PROOFS");

        var now = DateTime.UtcNow;
        var key = $"pod/{d.MaDonHang}/{Guid.NewGuid():N}{Extension(mime!)}";
        await storage.Save(key, content, ct);
        var row = new BangChungGiaoHang
        {
            MaDonHang = d.MaDonHang, MaLanGiao = attempt.MaLanGiao, LoaiBangChung = "PHOTO", NhaCungCapLuuTru = storage.Provider, KhoaLuuTru = key,
            LoaiNoiDung = mime!, KichThuoc = content.Length, Sha256 = sha, MaShipper = actor.Id, TaiLenLuc = now,
            // The shipper's clock is only a hint; refuse nonsense but never rely on it.
            ChupLuc = capturedAt is DateTime t && t.ToUniversalTime() <= now.AddMinutes(5) && t.ToUniversalTime() > now.AddDays(-1) ? t.ToUniversalTime() : null,
        };
        db.BangChungGiaoHang.Add(row);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Describe(row, duplicate: false);
    }

    private static object Describe(BangChungGiaoHang p, bool duplicate) => new { p.MaBangChung, p.MaLanGiao, p.LoaiBangChung, p.LoaiNoiDung, p.KichThuoc, p.TaiLenLuc, duplicate };

    private static bool CanRemove(RequestActor actor, DonGiaoTanNoi shipment, LanGiaoHang attempt, BangChungGiaoHang proof) =>
        actor.Role == "Shipper" && shipment.PhienBanQuyTrinh == 2 && shipment.MaShipper == actor.Id
        && shipment.TrangThaiVanChuyen == ShipmentStatus.OutForDelivery && attempt.KetQua == "IN_PROGRESS"
        && attempt.MaDonHang == shipment.MaDonHang && proof.MaDonHang == shipment.MaDonHang
        && proof.MaLanGiao == attempt.MaLanGiao && proof.MaShipper == actor.Id;

    public async Task Remove(RequestActor actor, string maVanDon, long proofId, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Shipper", "Chỉ shipper được sửa ảnh bằng chứng.", 403);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        // Serialize removal with delivery completion, which locks the same shipment.
        var shipment = (await db.DonGiaoTanNoi.FromSqlInterpolated($"SELECT * FROM dbo.DonGiaoTanNoi WITH (UPDLOCK, ROWLOCK) WHERE MaVanDon = {maVanDon}").ToListAsync(ct)).SingleOrDefault()
            ?? throw new ApiException(404, "Không tìm thấy vận đơn.");
        Guard.Require(shipment.MaShipper == actor.Id, "Đơn này không được giao cho bạn.", 403);
        var proof = await db.BangChungGiaoHang.SingleOrDefaultAsync(x => x.MaBangChung == proofId && x.MaDonHang == shipment.MaDonHang, ct)
            ?? throw new ApiException(404, "Không tìm thấy ảnh bằng chứng.");
        var attempt = await db.LanGiaoHang.SingleAsync(x => x.MaLanGiao == proof.MaLanGiao, ct);
        Guard.Require(CanRemove(actor, shipment, attempt, proof), "Chỉ được xóa ảnh của lần giao đang diễn ra trước khi xác nhận giao thành công.", 409);
        db.BangChungGiaoHang.Remove(proof);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<ProofFile> Open(RequestActor actor, long proofId, CancellationToken ct)
    {
        var p = await db.BangChungGiaoHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaBangChung == proofId, ct)
            ?? throw new ApiException(404, "Không tìm thấy ảnh.", "PROOF_NOT_FOUND");
        var uid = actor.Id;
        var allowed = await (from o in db.DonHang.AsNoTracking()
                             join d in db.DonGiaoTanNoi.AsNoTracking() on o.MaDonHang equals d.MaDonHang
                             where o.MaDonHang == p.MaDonHang
                             select actor.Role == "Admin" || actor.Role == "Staff"
                                 || actor.Role == "Buyer" && o.MaNguoiMua == uid
                                 || actor.Role == "Seller" && db.CuaHang.Any(c => c.MaCuaHang == o.MaCuaHang && c.MaNguoiBan == uid)
                                 || actor.Role == "Shipper" && d.MaShipper == uid).SingleOrDefaultAsync(ct);
        Guard.Require(allowed, "Bạn không có quyền xem ảnh này.", 403, "FORBIDDEN");
        var stream = await storage.Open(p.KhoaLuuTru, ct) ?? throw new ApiException(404, "Tệp ảnh không còn tồn tại.", "PROOF_FILE_MISSING");
        return new ProofFile(stream, p.LoaiNoiDung, p.KichThuoc);
    }
}
