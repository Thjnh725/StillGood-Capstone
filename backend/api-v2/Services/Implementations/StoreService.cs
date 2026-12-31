using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class StoreService(V2DbContext db, IOwnershipService ownership) : IStoreService
{

    public async Task<object> Get(RequestActor actor, CancellationToken ct) => await PublicStoreProfiles(null, ct);

    public async Task<object> Mine(RequestActor actor, CancellationToken ct) => await db.CuaHang.Where(x => x.MaNguoiBan == actor.Id).AsNoTracking()
        .Select(x => new
        {
            x.MaCuaHang, x.MaNguoiBan, x.TenCuaHang, x.MoTa, x.HinhAnh, x.DiaChi, x.Hotline, x.GioLamViec,
            x.KinhDo, x.ViDo, x.MaSoThue, x.LoaiHinhKinhDoanh, x.HinhAnhGiayPhep,
            x.TrangThaiHoatDong, x.TrangThaiXetDuyet, x.MaNhanVienXetDuyet,
            x.NgayDangKy, x.NgayXetDuyet, x.LyDoTuChoi, x.CreatedAt, x.UpdatedAt,
            x.MucViPham, x.KhoaDen, x.SoLanTamKhoa, x.LyDoKhoa,
            tamKhoa = x.TrangThaiHoatDong == "INACTIVE" && (x.MucViPham >= 3 || x.KhoaDen != null),
            // Reuses the same shape the public storefront profile already uses
            // (ngayThamGia/soSanPham) so the shared `store()` frontend mapper
            // picks these up without any frontend-side name mapping.
            ngayThamGia = x.NgayDangKy,
            soSanPham = db.SanPham.Count(p => p.MaCuaHang == x.MaCuaHang),
        })
        .ToListAsync(ct);

    public Task<CuaHang> Create(RequestActor actor, StoreRequest r, CancellationToken ct) => Save(actor, null, r, ct);

    public Task<CuaHang> Update(RequestActor actor, int id, StoreRequest r, CancellationToken ct) => Save(actor, id, r, ct);

    private async Task<CuaHang> Save(RequestActor actor, int? id, StoreRequest r, CancellationToken ct)
    {
        var taxCode = r.MaSoThue.Trim();
        Require(!await db.CuaHang.AnyAsync(x => x.MaSoThue == taxCode && (!id.HasValue || x.MaCuaHang != id.Value), ct), "Mã số thuế này đã được sử dụng cho cửa hàng khác.", 409);
        var store = id.HasValue ? await ownership.OwnedStore(id.Value, actor.Id, ct) : new CuaHang { MaNguoiBan = actor.Id };
        store.TenCuaHang = r.TenCuaHang.Trim();
        store.DiaChi = r.DiaChi.Trim();
        store.MaSoThue = taxCode;
        store.HinhAnh = Integrations.AzureStorage.AzureStorageSettings.ToStoredImage(r.HinhAnh);
        store.MoTa = r.MoTa;
        store.HinhAnhGiayPhep = r.HinhAnhGiayPhep;
        store.ViDo = r.ViDo;
        store.KinhDo = r.KinhDo;
        store.Hotline = string.IsNullOrWhiteSpace(r.Hotline) ? null : r.Hotline.Trim();
        store.GioLamViec = string.IsNullOrWhiteSpace(r.GioLamViec) ? null : r.GioLamViec.Trim();
        store.LoaiHinhKinhDoanh = r.LoaiHinhKinhDoanh;
        store.UpdatedAt = DateTime.UtcNow;
        if (!id.HasValue)
        {
            store.TrangThaiXetDuyet = "PENDING";
            store.TrangThaiHoatDong = "INACTIVE";
            db.CuaHang.Add(store);
        }
        else if (store.TrangThaiXetDuyet is "REJECTED" or "REQUIRES_UPDATE")
        {
            // Editing a rejected store resubmits it for another admin review.
            store.TrangThaiXetDuyet = "PENDING";
            store.TrangThaiHoatDong = "INACTIVE";
            store.LyDoTuChoi = null;
            store.MaNhanVienXetDuyet = null;
            store.NgayXetDuyet = null;
        }
        await db.SaveChangesAsync(ct);
        return store;
    }


    public async Task<object> Dashboard(RequestActor actor, int id, CancellationToken ct)
    {
        await ownership.OwnedStore(id, actor.Id, ct);
        var q = db.DonHang.Where(x => x.MaCuaHang == id);
        var now = DateTime.UtcNow;

        // Trend window: last 7 days vs the 7 days before that is the meaningful
        // comparison once a store has a few weeks of history. A brand-new demo
        // store (seeded a day or two ago) has no "7 days ago" to compare against
        // — rather than show nothing, fall back to a 1-day window so the trend
        // still reflects something real, and say so in the label.
        var hasWeekHistory = await db.DonHang.AnyAsync(x => x.MaCuaHang == id && x.NgayDatHang < now.AddDays(-7), ct);
        var cmpStart = hasWeekHistory ? now.AddDays(-7) : now.AddDays(-1);
        var cmpPrevStart = hasWeekHistory ? now.AddDays(-14) : now.AddDays(-2);
        var trendLabel = hasWeekHistory ? "so với 7 ngày trước" : "so với hôm qua";

        var orderCounts = await q.GroupBy(x => 1).Select(g => new
        {
            Total = g.Count(),
            Pending = g.Count(x => x.TrangThaiDonHang == "PENDING_CONFIRMATION" || x.TrangThaiDonHang == "PENDING_PAYMENT"),
            Current = g.Count(x => x.NgayDatHang >= cmpStart && x.NgayDatHang < now),
            Previous = g.Count(x => x.NgayDatHang >= cmpPrevStart && x.NgayDatHang < cmpStart)
        }).SingleOrDefaultAsync(ct);
        // Revenue is the seller's product revenue (see SellerRevenue): the same definition for the headline figure and for
        // its trend, counted on the day each order became COMPLETED (not the day it was placed).
        var revenuePeriods = await SellerRevenue.Lines(db, id).Where(x => x.CompletedAt >= cmpPrevStart && x.CompletedAt < now)
            .GroupBy(x => x.CompletedAt >= cmpStart)
            .Select(g => new { Current = g.Key, Revenue = g.Sum(x => x.ProductRevenue - x.Refunded) }).ToListAsync(ct);
        var thisPeriodPaid = revenuePeriods.Where(x => x.Current).Sum(x => x.Revenue);
        var lastPeriodPaid = revenuePeriods.Where(x => !x.Current).Sum(x => x.Revenue);
        // previous == 0 is only a "no baseline" situation when current also moved away
        // from zero (can't express that as a percentage). If both periods are
        // genuinely zero, that is a real, computable 0% (flat) change.
        static double? Trend(decimal current, decimal previous)
        {
            if (previous == 0) return current == 0 ? 0 : null;
            return (double)((current - previous) / previous * 100);
        }
        static double? TrendInt(int current, int previous) => Trend(current, previous);

        // "Orders that entered PENDING_CONFIRMATION this period vs the one before" —
        // a real, honestly-computed flow metric (not a fabricated number) standing
        // in for how the pending queue is trending, since we don't keep historical
        // snapshots of the live pending count itself.
        var pendingEntries = await (from h in db.LichSuDonHang
            join o in db.DonHang on h.MaDonHang equals o.MaDonHang
            where o.MaCuaHang == id && h.TrangThaiMoi == "PENDING_CONFIRMATION"
                && h.ThoiGian >= cmpPrevStart && h.ThoiGian < now
            select h.ThoiGian).GroupBy(t => t >= cmpStart)
            .Select(g => new { Current = g.Key, Count = g.Count() }).ToListAsync(ct);
        var pendingThisPeriod = pendingEntries.Where(x => x.Current).Sum(x => x.Count);
        var pendingLastPeriod = pendingEntries.Where(x => !x.Current).Sum(x => x.Count);

        var in3 = now.AddDays(3);
        var in7 = now.AddDays(7);
        var in14 = now.AddDays(14);
        var in3Ago = cmpStart.AddDays(3);

        var lotStats = await (from lot in db.LoSanPham.AsNoTracking()
            join p in db.SanPham.AsNoTracking() on lot.MaSanPham equals p.MaSanPham
            where p.MaCuaHang == id && lot.TrangThai != "DISPOSED" && lot.TrangThai != "RETURNED"
            group lot by 1 into g
            select new
            {
                total = g.Sum(x => x.SoLuongTon),
                expired = g.Sum(x => x.HanSuDung <= now ? x.SoLuongTon : 0),
                within3 = g.Sum(x => x.HanSuDung > now && x.HanSuDung <= in3 ? x.SoLuongTon : 0),
                within7 = g.Sum(x => x.HanSuDung > in3 && x.HanSuDung <= in7 ? x.SoLuongTon : 0),
                within14 = g.Sum(x => x.HanSuDung > in7 && x.HanSuDung <= in14 ? x.SoLuongTon : 0),
                over14 = g.Sum(x => x.HanSuDung > in14 ? x.SoLuongTon : 0),
                normal = g.Sum(x => x.HanSuDung > in7 ? x.SoLuongTon : 0),
                near = g.Sum(x => x.HanSuDung > now && x.HanSuDung <= in14 ? x.SoLuongTon : 0),
                expiredAgo = g.Sum(x => x.HanSuDung <= cmpStart ? x.SoLuongTon : 0),
                within3Ago = g.Sum(x => x.HanSuDung > cmpStart && x.HanSuDung <= in3Ago ? x.SoLuongTon : 0)
            }).SingleOrDefaultAsync(ct);

        var expiredUnits = lotStats?.expired ?? 0;
        var within3Units = lotStats?.within3 ?? 0;
        var within7Units = lotStats?.within7 ?? 0;
        var within14Units = lotStats?.within14 ?? 0;
        var over14Units = lotStats?.over14 ?? 0;
        var normalUnits = lotStats?.normal ?? 0;
        var nearExpiryUnits = lotStats?.near ?? 0;
        var inventoryUnits = lotStats?.total ?? 0;
        var expirySales = await ExpirySalesReport.ForOrders(db, q, ct);
        var expiredUnitsAgo = lotStats?.expiredAgo ?? 0;
        var within3UnitsAgo = lotStats?.within3Ago ?? 0;

        return new
        {
            orders = orderCounts?.Total ?? 0,
            ordersTrend = Trend(orderCounts?.Current ?? 0, orderCounts?.Previous ?? 0),
            pending = orderCounts?.Pending ?? 0,
            pendingTrend = TrendInt(pendingThisPeriod, pendingLastPeriod),
            completedRevenue = await SellerRevenue.Total(db, id, ct),
            revenueTrend = Trend(thisPeriodPaid, lastPeriodPaid),
            expiredUnits,
            expirySales,
            nearExpiryUnits,
            nearExpiryInventoryPercent = inventoryUnits == 0 ? 0m : decimal.Round(100m * nearExpiryUnits / inventoryUnits, 2),
            expiredInventoryPercent = inventoryUnits == 0 ? 0m : decimal.Round(100m * expiredUnits / inventoryUnits, 2),
            expiredTrend = TrendInt(expiredUnits, expiredUnitsAgo),
            expiringUnits = within3Units,
            expiringTrend = TrendInt(within3Units, within3UnitsAgo),
            trendLabel,
            expiryBuckets = new
            {
                expired = expiredUnits,
                within3 = within3Units,
                within7 = within7Units,
                within14 = within14Units,
                over14 = over14Units,
                normal = normalUnits,
                total = expiredUnits + within3Units + within7Units + within14Units + over14Units,
            },
        };
    }


    public async Task<object> ProductStats(RequestActor actor, int id, DateTime from, DateTime to, CancellationToken ct)
    {
        await ownership.OwnedStore(id, actor.Id, ct);
        Guard.Require(to > from && (to - from).TotalDays <= 366, "Vui lòng chọn ngày kết thúc không trước ngày bắt đầu và khoảng thời gian tối đa 366 ngày.");
        var orders = db.DonHang.AsNoTracking().Where(x => x.MaCuaHang == id && x.NgayDatHang >= from && x.NgayDatHang < to);
        var summary = await orders.GroupBy(x => 1).Select(g => new
        {
            tongDon = g.Count(),
            hoanTat = g.Count(x => x.TrangThaiDonHang == "COMPLETED"),
            huy = g.Count(x => x.TrangThaiDonHang == "CANCELLED"),
        }).SingleOrDefaultAsync(ct) ?? new { tongDon = 0, hoanTat = 0, huy = 0 };
        var sold = await (from o in orders
                          join d in db.ChiTietDonHang.AsNoTracking() on o.MaDonHang equals d.MaDonHang
                          join lot in db.LoSanPham.AsNoTracking() on d.MaLo equals lot.MaLo
                          join p in db.SanPham.AsNoTracking() on lot.MaSanPham equals p.MaSanPham
                          where o.TrangThaiDonHang == "COMPLETED"
                          group new { d, p } by new { p.MaSanPham, p.TenSanPham } into g
                          select new
                          {
                              g.Key.MaSanPham,
                              g.Key.TenSanPham,
                              soLuongBan = g.Sum(x => x.d.SoLuong),
                              doanhSo = g.Sum(x => x.d.DonGia * x.d.SoLuong),
                              giaGocTong = g.Sum(x => x.d.DonGiaGoc * x.d.SoLuong),
                          }).ToListAsync(ct);
        var now = DateTime.UtcNow;
        var in3 = now.AddDays(3);
        var in7 = now.AddDays(7);
        var stockAggs = await (from lot in db.LoSanPham.AsNoTracking()
                               join p in db.SanPham.AsNoTracking() on lot.MaSanPham equals p.MaSanPham
                               where p.MaCuaHang == id
                               group lot by lot.MaSanPham into g
                               select new
                               {
                                   MaSanPham = g.Key,
                                   tonKho = g.Sum(x => x.SoLuongTon),
                                   dangGiu = g.Sum(x => x.SoLuongDaGiu),
                                   hetHanChuaBan = g.Sum(x => x.HanSuDung <= now ? x.SoLuongTon : 0),
                                   expiredUnits = g.Sum(x => x.TrangThai != "DISPOSED" && x.TrangThai != "RETURNED" && x.HanSuDung <= now ? x.SoLuongTon : 0),
                                   within3Units = g.Sum(x => x.TrangThai != "DISPOSED" && x.TrangThai != "RETURNED" && x.HanSuDung > now && x.HanSuDung <= in3 ? x.SoLuongTon : 0),
                                   within7Units = g.Sum(x => x.TrangThai != "DISPOSED" && x.TrangThai != "RETURNED" && x.HanSuDung > in3 && x.HanSuDung <= in7 ? x.SoLuongTon : 0),
                               }).ToDictionaryAsync(x => x.MaSanPham, ct);

        var urgentLots = (await (from lot in db.LoSanPham.AsNoTracking()
                                 join p in db.SanPham.AsNoTracking() on lot.MaSanPham equals p.MaSanPham
                                 where p.MaCuaHang == id && lot.SoLuongTon > 0 && lot.TrangThai != "DISPOSED" && lot.TrangThai != "RETURNED"
                                 orderby lot.HanSuDung
                                 select new
                                 {
                                     lot.MaSanPham,
                                     lot.MaLoCuaNguoiBan,
                                     lot.HanSuDung,
                                     HinhAnh = lot.HinhAnh ?? p.HinhAnh,
                                     lot.SoLuongTon
                                 }).ToListAsync(ct))
                         .GroupBy(x => x.MaSanPham)
                         .ToDictionary(g => g.Key, g => g.First());

        var soldByProduct = sold.ToDictionary(x => x.MaSanPham);
        var products = (await (from p in db.SanPham.AsNoTracking()
                                join c in db.DanhMuc.AsNoTracking() on p.MaDanhMuc equals c.MaDanhMuc into cj
                                from c in cj.DefaultIfEmpty()
                                where p.MaCuaHang == id
                                select new { p.MaSanPham, p.TenSanPham, p.MaDanhMuc, TenDanhMuc = c != null ? c.TenDanhMuc : null }).ToListAsync(ct))
            .Select(p =>
            {
                var s = soldByProduct.GetValueOrDefault(p.MaSanPham);
                var k = stockAggs.GetValueOrDefault(p.MaSanPham);
                var urgent = urgentLots.GetValueOrDefault(p.MaSanPham);
                return new
                {
                    maSanPham = p.MaSanPham,
                    tenSanPham = p.TenSanPham,
                    maDanhMuc = p.MaDanhMuc,
                    tenDanhMuc = p.TenDanhMuc ?? "Chưa phân loại",
                    soLuongBan = s?.soLuongBan ?? 0,
                    doanhSo = s?.doanhSo ?? 0m,
                    tyLeGiamTB = s is { giaGocTong: > 0 } ? Math.Round((1 - s.doanhSo / s.giaGocTong) * 100, 1) : 0m,
                    tonKho = k?.tonKho ?? 0,
                    dangGiu = k?.dangGiu ?? 0,
                    hetHanChuaBan = k?.hetHanChuaBan ?? 0,
                    expiredUnits = k?.expiredUnits ?? 0,
                    within3Units = k?.within3Units ?? 0,
                    within7Units = k?.within7Units ?? 0,
                    lotCode = urgent?.MaLoCuaNguoiBan,
                    lotExpiry = urgent?.HanSuDung,
                    lotImage = urgent?.HinhAnh,
                    lotStock = urgent?.SoLuongTon ?? 0,
                };
            })
            .OrderByDescending(x => x.doanhSo)
            .ToList();
        return new { tongQuan = summary, sanPham = products };
    }

    public async Task<object> Revenue(RequestActor actor, int id, DateTime from, DateTime to, CancellationToken ct)
    {
        await ownership.OwnedStore(id, actor.Id, ct);
        Guard.Require(to > from && (to - from).TotalDays <= 366, "Vui lòng chọn ngày kết thúc không trước ngày bắt đầu và khoảng thời gian tối đa 366 ngày.");
        // Seller product revenue (no shipping, net of refunds the ledger reversed), per day the order became COMPLETED.
        return await SellerRevenue.Lines(db, id).Where(x => x.CompletedAt >= from && x.CompletedAt < to)
            .GroupBy(x => x.CompletedAt.Date)
            .Select(g => new { date = g.Key, orders = g.Count(), revenue = g.Sum(x => x.ProductRevenue - x.Refunded) })
            .OrderBy(x => x.date).ToListAsync(ct);
    }


}

