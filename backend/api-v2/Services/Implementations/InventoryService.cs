using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class InventoryService(V2DbContext db, IOwnershipService ownership,
    StillGood.Api.V2.Services.Notifications.NotificationQueue? queue = null) : IInventoryService
{

    public async Task<object> Alerts(RequestActor actor, CancellationToken ct) => await (
        from a in db.CanhBaoHanSuDung
        join l in db.LoSanPham on a.MaLo equals l.MaLo
        join p in db.SanPham on l.MaSanPham equals p.MaSanPham
        join s in db.CuaHang on p.MaCuaHang equals s.MaCuaHang
        where s.MaNguoiBan == actor.Id
        select new
        {
            a.MaCanhBao,
            a.MaLo,
            a.LoaiCanhBao,
            a.SoNgayConLai,
            a.NoiDung,
            a.DaDoc,
            a.ThoiGian,
            p.MaSanPham,
            p.TenSanPham,
            HinhAnh = l.HinhAnh ?? p.HinhAnh,
            l.MaLoCuaNguoiBan,
            l.HanSuDung,
            l.LoaiHanSuDung,
            l.NgayHanSuDungTrenNhan,
            l.MaChinhSachHanSuDung,
            l.SoLuongTon,
        }).AsNoTracking()
        .OrderBy(x => x.LoaiCanhBao == "EXPIRED" || x.SoNgayConLai <= 0 ? 1 : 0)
        .ThenBy(x => x.LoaiCanhBao == "EXPIRED" || x.SoNgayConLai <= 0 ? -x.SoNgayConLai : x.SoNgayConLai)
        .ThenByDescending(x => x.MaCanhBao)
        .Take(200)
        .ToListAsync(ct);

    public async Task<object> Scan(RequestActor actor, CancellationToken ct) =>
        new { changed = await ScanScope(actor.Id, ct) };

    public Task<int> ScanAll(CancellationToken ct) => ScanScope(null, ct);

    private async Task<int> ScanScope(int? sellerId, CancellationToken ct)
    {
        var changed = 0;
        var after = 0;
        // Keyset pages keep memory bounded. All instances and the manual scan use the same row locks.
        while (true)
        {
            var scanTime = DateTime.UtcNow;
            var day1 = scanTime.AddDays(1); var day3 = scanTime.AddDays(3);
            var day7 = scanTime.AddDays(7); var day14 = scanTime.AddDays(14);
            var ids = await (from l in db.LoSanPham.AsNoTracking()
                join p in db.SanPham on l.MaSanPham equals p.MaSanPham
                join s in db.CuaHang on p.MaCuaHang equals s.MaCuaHang
                where l.MaLo > after && l.TrangThai != "DISPOSED" && l.TrangThai != "RETURNED"
                    && (sellerId == null || s.MaNguoiBan == sellerId)
                    && (l.MucDoCanHan != (l.HanSuDung <= scanTime ? "EXPIRED" : l.HanSuDung < day1 ? "SAME_DAY"
                        : l.HanSuDung <= day3 ? "URGENT" : l.HanSuDung <= day7 ? "MEDIUM" : l.HanSuDung <= day14 ? "LIGHT" : "NORMAL")
                        || l.HanSuDung <= scanTime && l.TrangThai != "EXPIRED")
                orderby l.MaLo select l.MaLo).Take(200).ToListAsync(ct);
            if (ids.Count == 0) break;
            foreach (var id in ids)
            {
                await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                // Read the current value only after acquiring the update lock, not from the change tracker.
                var lot = await db.LoSanPham.FromSqlInterpolated(
                    $"SELECT * FROM dbo.LoSanPham WITH (UPDLOCK, HOLDLOCK) WHERE MaLo = {id}")
                    .AsNoTracking().SingleOrDefaultAsync(ct);
                if (lot == null) { await tx.CommitAsync(ct); continue; }
                var seller = await (from p in db.SanPham join s in db.CuaHang on p.MaCuaHang equals s.MaCuaHang
                    where p.MaSanPham == lot.MaSanPham select s.MaNguoiBan).SingleAsync(ct);
                if (sellerId != null && sellerId != seller) { await tx.CommitAsync(ct); continue; }
                var now = DateTime.UtcNow;
                var oldLevel = lot.MucDoCanHan;
                var updated = ExpiryRules.Apply(lot, now);
                ThongBao? notification = null;
                if (updated)
                {
                    // Only expiry columns are written. Stock/reservations/order history are never touched.
                    await db.LoSanPham.Where(x => x.MaLo == id).ExecuteUpdateAsync(set => set
                        .SetProperty(x => x.MucDoCanHan, lot.MucDoCanHan)
                        .SetProperty(x => x.TrangThai, lot.TrangThai)
                        .SetProperty(x => x.UpdatedAt, now), ct);
                    changed++;
                }
                if (oldLevel != lot.MucDoCanHan && lot.MucDoCanHan != "NORMAL")
                {
                    var content = $"Lô {lot.MaLoCuaNguoiBan}: {lot.MucDoCanHan}.";
                    db.CanhBaoHanSuDung.Add(new CanhBaoHanSuDung { MaLo = id,
                        LoaiCanhBao = lot.MucDoCanHan, SoNgayConLai = (int)Math.Ceiling((lot.HanSuDung - now).TotalDays),
                        NoiDung = content, ThoiGian = now });
                    notification = new ThongBao { VaiTroNhan = "SELLER", MaNguoiNhan = seller,
                        Loai = "HAN_SU_DUNG_" + lot.MucDoCanHan, TieuDe = "Cảnh báo hạn sử dụng",
                        NoiDung = content, ThoiGianTao = now,
                        DuLieu = System.Text.Json.JsonSerializer.Serialize(new { maLo = id, maSanPham = lot.MaSanPham,
                            mucDoCanHan = lot.MucDoCanHan, hanSuDung = lot.HanSuDung }) };
                    db.ThongBao.Add(notification);
                    await db.SaveChangesAsync(ct);
                }
                await tx.CommitAsync(ct);
                if (notification != null)
                {
                    // Persist before enqueue: a restart may lose the realtime hint, never the inbox item.
                    queue?.Enqueue(new("SELLER", seller, notification.Loai, notification.TieuDe,
                        notification.NoiDung, notification.DuLieu!, null, notification.MaThongBao));
                    db.Entry(notification).State = EntityState.Detached;
                    foreach (var entry in db.ChangeTracker.Entries<CanhBaoHanSuDung>().ToArray())
                        entry.State = EntityState.Detached;
                }
            }
            after = ids[^1];
        }
        return changed;
    }


    public async Task<object> Dispose(RequestActor actor, int id, DisposalRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var lot = await db.LoSanPham.SingleOrDefaultAsync(x => x.MaLo == id, ct) ?? throw new ApiException(404, "Lot not found.");
        await ownership.OwnedProduct(lot.MaSanPham, actor.Id, ct);
        Guard.Require(lot.HanSuDung <= DateTime.UtcNow && lot.SoLuongDaGiu == 0 && r.SoLuong <= lot.SoLuongTon, "Only unreserved expired stock can be disposed/returned. Cancel outstanding reservations first.", 409);
        Guard.Require(r.HinhThucXuLy is "DISPOSED" or "RETURNED_TO_SUPPLIER", "Expired goods cannot be donated.");
        lot.SoLuongTon -= r.SoLuong;
        lot.MucDoCanHan = "EXPIRED";
        lot.TrangThai = lot.SoLuongTon == 0 ? r.HinhThucXuLy == "DISPOSED" ? "DISPOSED" : "RETURNED" : "EXPIRED";
        db.XuLyHangHetHan.Add(new XuLyHangHetHan { MaLo = id, SoLuong = r.SoLuong, HinhThucXuLy = r.HinhThucXuLy, NguoiThucHienId = actor.Id, GhiChu = r.GhiChu, ThoiGianPhatHien = DateTime.UtcNow, ThoiGianXuLy = DateTime.UtcNow });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new
        {
            lot.MaLo,
            lot.SoLuongTon,
            lot.TrangThai
        };
    }


}
