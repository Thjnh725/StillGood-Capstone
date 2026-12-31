using StillGood.Api.V2.Domain;
using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class ViolationService(V2DbContext db, INotificationService notifications, IConfiguration config) : IViolationService
{
    public async Task RecordFromRefund(HoanTien refund, CancellationToken ct)
    {
        if (refund.MaKhieuNai == null)
            return;
        await RecordFromComplaint(refund.MaKhieuNai.Value, ct);
    }

    // Same points whether the complaint ended in a refund or a replacement: the store was at fault either way.
    public async Task RecordFromComplaint(int maKhieuNai, CancellationToken ct)
    {
        if (await db.ViPham.AnyAsync(x => x.MaKhieuNai == maKhieuNai, ct) || db.ViPham.Local.Any(x => x.MaKhieuNai == maKhieuNai))
            return;
        var complaint = await db.KhieuNai.SingleAsync(x => x.MaKhieuNai == maKhieuNai, ct);
        // A tier-1 request settled between buyer and seller carries no violation points and does not count towards a warning or lock.
        if (complaint.Tang == 1)
            return;
        var (diem, loai) = complaint.LoaiKhieuNai switch
        {
            "EXPIRY_MISMATCH" => ((byte)2, "AN_TOAN_THUC_PHAM"),
            "DAMAGED" => ((byte)1, "KHIEU_NAI"),
            "WRONG_ITEM" or "MISSING_ITEM" => ((byte)1, "KHIEU_NAI"),
            "DELIVERY" => ((byte)0, "KHIEU_NAI"),
            _ => ((byte)1, "KHIEU_NAI"),
        };
        if (diem == 0)
            return; // "Hàng do đơn vị vận chuyển" — không tính cho cửa hàng.
        var maCuaHang = await (from line in db.ChiTietDonHang
                                join o in db.DonHang on line.MaDonHang equals o.MaDonHang
                                where line.MaChiTietDonHang == complaint.MaChiTietDonHang
                                select o.MaCuaHang).SingleAsync(ct);
        db.ViPham.Add(new ViPham
        {
            MaCuaHang = maCuaHang,
            MaKhieuNai = maKhieuNai,
            Diem = diem,
            LoaiViPham = loai,
            GhiChu = complaint.PhuongAnXuLy == "REPLACE"
                ? $"Khiếu nại #{maKhieuNai} được chấp nhận và đổi sản phẩm"
                : $"Khiếu nại #{maKhieuNai} được chấp nhận và hoàn tiền",
        });
    }

    private (int WarnAt, int LockAt, int LockDays, int WindowDays) Settings() => (
        config.GetValue<int?>("Violations:WarningCount") ?? ViolationRules.DefaultWarningCount,
        config.GetValue<int?>("Violations:LockCount") ?? ViolationRules.DefaultLockCount,
        config.GetValue<int?>("Violations:LockDays") ?? ViolationRules.DefaultLockDays,
        config.GetValue<int?>("Violations:WindowDays") ?? ViolationRules.DefaultWindowDays);

    public async Task<object> Get(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);
        var now = DateTime.UtcNow;
        var rules = Settings();
        var windowStart = now.AddDays(-rules.WindowDays);
        var from30 = now.AddDays(-30);
        var from90 = now.AddDays(-90);
        var stores = await db.CuaHang.AsNoTracking()
            .Where(s => s.TrangThaiXetDuyet == "APPROVED")
            .Select(s => new { s.MaCuaHang, s.TenCuaHang, s.MucViPham, s.KhoaDen, s.SoLanTamKhoa, s.LyDoKhoa, s.TrangThaiHoatDong, s.KhoaTuLuc })
            .ToListAsync(ct);
        var eligibleCounts = await (from violation in db.ViPham
            join store in db.CuaHang on violation.MaCuaHang equals store.MaCuaHang
            where store.TrangThaiXetDuyet == "APPROVED" && violation.MaKhieuNai != null
                && violation.ThoiGian > windowStart
                && (store.KhoaTuLuc == null || violation.ThoiGian > store.KhoaTuLuc)
            group violation by violation.MaCuaHang into g
            select new { Id = g.Key, Count = g.Select(x => x.MaKhieuNai).Distinct().Count() })
            .ToDictionaryAsync(x => x.Id, x => x.Count, ct);
        var completedCounts = await db.DonHang.Where(x => x.TrangThaiDonHang == "COMPLETED" && x.NgayDatHang >= from30)
            .GroupBy(x => x.MaCuaHang).Select(g => new { MaCuaHang = g.Key, Count = g.Count() }).ToListAsync(ct);
        var violations30 = await db.ViPham.Where(x => x.ThoiGian >= from30)
            .GroupBy(x => x.MaCuaHang).Select(g => new { MaCuaHang = g.Key, SoKhieuNai = g.Select(x => x.MaKhieuNai).Distinct().Count() })
            .ToListAsync(ct);
        var points90 = await db.ViPham.Where(x => x.ThoiGian >= from90)
            .GroupBy(x => x.MaCuaHang).Select(g => new { MaCuaHang = g.Key, Diem = g.Sum(x => (int)x.Diem) })
            .ToListAsync(ct);
        var foodSafety30 = await db.ViPham.Where(x => x.LoaiViPham == "AN_TOAN_THUC_PHAM" && x.ThoiGian >= from30)
            .Select(x => x.MaCuaHang).Distinct().ToListAsync(ct);
        // Tier-1 requests the seller agreed to: shown so staff can spot a store that keeps getting them, but never turned into points.
        var agreed30 = await (from c in db.KhieuNai
                              join line in db.ChiTietDonHang on c.MaChiTietDonHang equals line.MaChiTietDonHang
                              join o in db.DonHang on line.MaDonHang equals o.MaDonHang
                              where c.Tang == 1 && c.NguoiBanChapNhanLuc != null && c.NguoiBanChapNhanLuc >= from30
                              group o by o.MaCuaHang into g
                              select new { MaCuaHang = g.Key, Count = g.Count() }).ToListAsync(ct);
        return stores.Select(s =>
        {
            var donHoanTat = completedCounts.FirstOrDefault(x => x.MaCuaHang == s.MaCuaHang)?.Count ?? 0;
            var soKhieuNai = violations30.FirstOrDefault(x => x.MaCuaHang == s.MaCuaHang)?.SoKhieuNai ?? 0;
            decimal? tyLe = donHoanTat >= 20 ? decimal.Round((decimal)soKhieuNai / donHoanTat, 4) : null;
            var diem90 = points90.FirstOrDefault(x => x.MaCuaHang == s.MaCuaHang)?.Diem ?? 0;
            var antoan = foodSafety30.Contains(s.MaCuaHang);
            return new
            {
                s.MaCuaHang,
                s.TenCuaHang,
                donHoanTat30Ngay = donHoanTat,
                soKhieuNaiChapNhan30Ngay = soKhieuNai,
                yeuCauDongY30Ngay = agreed30.FirstOrDefault(x => x.MaCuaHang == s.MaCuaHang)?.Count ?? 0,
                tyLeViPham = tyLe,
                diem90Ngay = diem90,
                coViPhamAnToan30Ngay = antoan,
                mucDeXuat = ViolationRules.ProposedLevel(eligibleCounts.GetValueOrDefault(s.MaCuaHang), rules.WarnAt, rules.LockAt, s.MucViPham, s.TrangThaiHoatDong == "ACTIVE"),
                soKhieuNaiTinhCheTai = eligibleCounts.GetValueOrDefault(s.MaCuaHang),
                nguongCanhBao = rules.WarnAt,
                nguongTamKhoa = rules.LockAt,
                soNgayKhoaDeXuat = rules.LockDays,
                soNgayXetCheTai = rules.WindowDays,
                mucHienTai = s.MucViPham == 2 ? (byte)1 : s.MucViPham,
                khoaDen = s.KhoaDen,
                soLanTamKhoa = s.SoLanTamKhoa,
                lyDoKhoa = s.LyDoKhoa,
                trangThaiHoatDong = s.TrangThaiHoatDong,
            };
        }).OrderByDescending(x => x.mucDeXuat).ThenByDescending(x => x.tyLeViPham).ToList();
    }

    public async Task Apply(RequestActor actor, int maCuaHang, ViolationApplyRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được áp dụng chế tài.", 403);
        Guard.Require(r.MucViPham is 0 or 1 or 3 or 4, "Mức chế tài không hợp lệ. Chỉ hỗ trợ bình thường, cảnh báo, tạm khóa hoặc khóa vĩnh viễn.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var store = StorePayoutPolicy.Track(db, await StorePayoutPolicy.Lock(db, maCuaHang, ct));
        store.MucViPham = r.MucViPham;
        store.LyDoKhoa = r.LyDo;
        store.UpdatedAt = DateTime.UtcNow;
        if (r.MucViPham >= 3)
        {
            store.KhoaTuLuc = DateTime.UtcNow;
            store.SoLanTamKhoa++;
            store.KhoaDen = r.MucViPham == 4 ? null : DateTime.UtcNow.AddDays(r.SoNgayKhoa ?? Settings().LockDays);
            store.TrangThaiHoatDong = "INACTIVE";
        }
        else if (store.TrangThaiHoatDong == "INACTIVE")
        {
            store.TrangThaiHoatDong = "ACTIVE";
            store.KhoaDen = null;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        if (r.MucViPham == 1)
            notifications.SendNotification(NotificationRouting.Seller, store.MaNguoiBan, NotificationEvents.CuaHangCanhBao,
                new { nguon = "ADMIN", maCuaHang = store.MaCuaHang, tenCuaHang = store.TenCuaHang, lyDo = r.LyDo?.Trim() });
    }

    public async Task Unlock(RequestActor actor, int maCuaHang, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được mở khóa.", 403);
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var store = StorePayoutPolicy.Track(db, await StorePayoutPolicy.Lock(db, maCuaHang, ct));
        store.TrangThaiHoatDong = "ACTIVE";
        store.KhoaDen = null;
        store.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task AutoEvaluate(DateTime now, CancellationToken ct)
    {
        var (warnAt, lockAt, lockDays, windowDays) = Settings();
        var stores = await db.CuaHang.AsNoTracking().Where(s => s.TrangThaiXetDuyet == "APPROVED" && s.TrangThaiHoatDong == "ACTIVE" && s.MucViPham < 4).ToListAsync(ct);
        var windowStart = now.AddDays(-windowDays);
        // Keep each store's last-lock cutoff in SQL; count each complaint only once.
        var counts = await (from violation in db.ViPham
            join store in db.CuaHang on violation.MaCuaHang equals store.MaCuaHang
            where store.TrangThaiXetDuyet == "APPROVED" && store.TrangThaiHoatDong == "ACTIVE" && store.MucViPham < 4
                && violation.MaKhieuNai != null && violation.ThoiGian > windowStart
                && (store.KhoaTuLuc == null || violation.ThoiGian > store.KhoaTuLuc)
            group violation by violation.MaCuaHang into g
            select new { Id = g.Key, Count = g.Select(x => x.MaKhieuNai).Distinct().Count() })
            .ToDictionaryAsync(x => x.Id, x => x.Count, ct);
        var notices = new List<(int Seller, string Loai, object Data)>();
        foreach (var candidate in stores)
        {
            // Most stores need no action. Avoid a transaction and locking SELECT
            // for each of them; candidates that need action are still rechecked
            // against the locked store below.
            if (ViolationRules.Decide(counts.GetValueOrDefault(candidate.MaCuaHang), warnAt, lockAt, candidate.MucViPham) == ViolationRules.Action.None)
                continue;
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            var store = StorePayoutPolicy.Track(db, await StorePayoutPolicy.Lock(db, candidate.MaCuaHang, ct));
            if (store.TrangThaiHoatDong != "ACTIVE" || store.MucViPham >= 4) continue;
            var count = counts.GetValueOrDefault(store.MaCuaHang);
            var action = ViolationRules.Decide(count, warnAt, lockAt, store.MucViPham);
            if (action == ViolationRules.Action.Lock)
            {
                store.MucViPham = 3;
                store.SoLanTamKhoa++;
                store.KhoaTuLuc = now;
                store.KhoaDen = now.AddDays(lockDays);
                store.TrangThaiHoatDong = "INACTIVE";
                store.LyDoKhoa = $"Tự động: {count} khiếu nại được chấp nhận trong {windowDays} ngày.";
                store.UpdatedAt = now;
                notices.Add((store.MaNguoiBan, NotificationEvents.CuaHangBiTamKhoa, new { soLan = count, ngay = windowDays, soNgayKhoa = lockDays, den = store.KhoaDen.Value.AddHours(7).ToString("dd/MM/yyyy HH:mm") + " (giờ VN)" }));
            }
            else if (action == ViolationRules.Action.Warn)
            {
                store.MucViPham = 1;
                store.UpdatedAt = now;
                notices.Add((store.MaNguoiBan, NotificationEvents.CuaHangCanhBao, new { soLan = count, ngay = windowDays, nguong = lockAt, soNgayKhoa = lockDays }));
            }
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        foreach (var n in notices)
            notifications.SendNotification(NotificationRouting.Seller, n.Seller, n.Loai, n.Data);
    }

    public async Task AutoUnlockExpired(DateTime now, CancellationToken ct)
    {
        var expired = await db.CuaHang.AsNoTracking().Where(x => x.TrangThaiHoatDong == "INACTIVE" && x.KhoaDen != null && x.KhoaDen <= now).ToListAsync(ct);
        foreach (var candidate in expired)
        {
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            var store = StorePayoutPolicy.Track(db, await StorePayoutPolicy.Lock(db, candidate.MaCuaHang, ct));
            if (store.TrangThaiHoatDong != "INACTIVE" || store.KhoaDen == null || store.KhoaDen > now) continue;
            store.TrangThaiHoatDong = "ACTIVE";
            store.KhoaDen = null;
            // Having served the lock, the store stays under watch (warning) rather than showing as locked.
            if (store.MucViPham == 3)
                store.MucViPham = 1;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
    }
}
