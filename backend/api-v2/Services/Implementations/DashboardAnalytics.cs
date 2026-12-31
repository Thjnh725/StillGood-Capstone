using Microsoft.EntityFrameworkCore;

namespace StillGood.Api.V2.Services.Implementations;

public sealed record DashboardWindow(DateTime Start, DateTime End, DateTime PreviousStart, int Days)
{
    public static DashboardWindow Create(DateOnly? from, DateOnly? to, DateTime now)
    {
        var today = DateOnly.FromDateTime(now.ToUniversalTime().AddHours(7));
        var last = to ?? today;
        Require(last.Year >= 1904 && last.Year < 9999, "Ngày kết thúc phải từ năm 1904 đến 9998.");
        var first = from ?? last.AddDays(-6);
        Require(first <= last, "Ngày bắt đầu không được sau ngày kết thúc.");
        var days = last.DayNumber - first.DayNumber + 1;
        Require(days <= 1096 && first.Year >= 1904 && last.Year < 9999, "Chọn tối đa 1096 ngày, từ năm 1904.");
        var start = DateTime.SpecifyKind(first.ToDateTime(TimeOnly.MinValue).AddHours(-7), DateTimeKind.Utc);
        return new(start, start.AddDays(days), start.AddDays(-days), days);
    }

    public static decimal? Growth(decimal current, decimal previous) => previous == 0
        ? current == 0 ? 0 : null : decimal.Round((current - previous) / Math.Abs(previous) * 100, 2);
}

// Read-only reporting: all one-to-many sources are aggregated before joining.
public static class DashboardAnalytics
{
    public static async Task<object> Read(V2DbContext db, int? storeId, DateOnly? from, DateOnly? to, string? groupBy, CancellationToken ct)
    {
        var w = DashboardWindow.Create(from, to, DateTime.UtcNow);
        var grouping = groupBy ?? (w.Days > 180 ? "month" : w.Days > 45 ? "week" : "day");
        Require(grouping is "day" or "week" or "month", "Nhóm thời gian không hợp lệ.");
        var orders = db.DonHang.AsNoTracking().Where(o => !storeId.HasValue || o.MaCuaHang == storeId.Value);
        var orderDays = await orders.Where(o => o.NgayDatHang >= w.PreviousStart && o.NgayDatHang < w.End)
            .GroupBy(o => new { Day = o.NgayDatHang.AddHours(7).Date, Status = o.TrangThaiDonHang })
            .Select(g => new { g.Key.Day, g.Key.Status, Count = g.Count() }).ToListAsync(ct);
        var completionEvents = from h in db.LichSuDonHang
                               join o in orders on h.MaDonHang equals o.MaDonHang
                               where h.TrangThaiMoi == "COMPLETED" && o.TrangThaiDonHang == "COMPLETED"
                               group h by h.MaDonHang into g
                               select new { Id = g.Key, At = g.Max(h => h.ThoiGian) };
        var completedDays = await (from h in completionEvents
            where h.At >= w.PreviousStart && h.At < w.End
            group h by h.At.AddHours(7).Date into g select new { Day = g.Key, Count = g.Count() }).ToListAsync(ct);
        var cancelEvents = from h in db.LichSuDonHang
                           join o in orders on h.MaDonHang equals o.MaDonHang
                           where h.TrangThaiMoi == "CANCELLED" && o.TrangThaiDonHang == "CANCELLED"
                           group h by h.MaDonHang into g
                           select new { Id = g.Key, At = g.Max(h => h.ThoiGian) };
        var cancelledDays = await (from h in cancelEvents
            where h.At >= w.PreviousStart && h.At < w.End
            group h by h.At.AddHours(7).Date into g select new { Day = g.Key, Count = g.Count() }).ToListAsync(ct);
        var revenue = SellerRevenue.Lines(db, storeId).Where(x => x.CompletedAt >= w.PreviousStart && x.CompletedAt < w.End);
        var revenueDays = await revenue.GroupBy(x => x.CompletedAt.AddHours(7).Date)
            .Select(g => new { Day = g.Key, Revenue = g.Sum(x => x.ProductRevenue - x.Refunded), Count = g.Count() }).ToListAsync(ct);
        var returned = from r in db.HoanTien
                       join line in db.ChiTietDonHang on r.MaChiTietDonHang equals line.MaChiTietDonHang
                       join o in orders on line.MaDonHang equals o.MaDonHang
                       where r.TrangThai == "SUCCEEDED"
                       group r by r.MaChiTietDonHang into g
                       select new { Id = g.Key, Units = g.Sum(x => x.SoLuongHoan ?? 0) };
        var sold = from r in revenue join line in db.ChiTietDonHang on r.MaDonHang equals line.MaDonHang
            join lot in db.LoSanPham on line.MaLo equals lot.MaLo
            join ret in returned on (int?)line.MaChiTietDonHang equals ret.Id into returns
            from ret in returns.DefaultIfEmpty()
            select new { r.CompletedAt, lot.MaSanPham, line.TenSanPhamSnapshot,
                Units = line.SoLuong - ((int?)ret.Units ?? 0) };
        var soldPeriods = await sold.GroupBy(x => x.CompletedAt >= w.Start)
            .Select(g => new { Current = g.Key, Units = g.Sum(x => x.Units > 0 ? x.Units : 0) }).ToListAsync(ct);
        var top = await sold.Where(x => x.CompletedAt >= w.Start).GroupBy(x => x.MaSanPham)
            .Select(g => new { productId = g.Key, name = g.Max(x => x.TenSanPhamSnapshot), units = g.Sum(x => x.Units > 0 ? x.Units : 0) })
            .Where(x => x.units > 0).OrderByDescending(x => x.units).ThenBy(x => x.productId).Take(10).ToListAsync(ct);
        var localStart = w.Start.AddHours(7).Date;
        object Metrics(bool current)
        {
            var total = orderDays.Where(x => (x.Day >= localStart) == current).Sum(x => x.Count);
            var completed = completedDays.Where(x => (x.Day >= localStart) == current).Sum(x => x.Count);
            var cancelled = cancelledDays.Where(x => (x.Day >= localStart) == current).Sum(x => x.Count);
            var paid = revenueDays.Where(x => (x.Day >= localStart) == current).Sum(x => x.Count);
            var amount = revenueDays.Where(x => (x.Day >= localStart) == current).Sum(x => x.Revenue);
            return new { revenue = amount, orders = (decimal)total, completed = (decimal)completed, cancelled = (decimal)cancelled,
                units = (decimal)soldPeriods.Where(x => x.Current == current).Sum(x => x.Units), average = paid == 0 ? 0 : amount / paid };
        }
        DateTime Bucket(DateTime day) => grouping == "month" ? new(day.Year, day.Month, 1)
            : grouping == "week" ? day.AddDays(-(((int)day.DayOfWeek + 6) % 7)) : day;
        var series = Enumerable.Range(0, w.Days).Select(i => localStart.AddDays(i)).GroupBy(Bucket)
            .Select(g => new { date = g.Key.ToString("yyyy-MM-dd"),
                revenue = revenueDays.Where(x => g.Contains(x.Day)).Sum(x => x.Revenue),
                orders = orderDays.Where(x => g.Contains(x.Day)).Sum(x => x.Count) }).ToList();
        return new { from = localStart.ToString("yyyy-MM-dd"), to = w.End.AddHours(7).AddDays(-1).ToString("yyyy-MM-dd"),
            previousFrom = w.PreviousStart.AddHours(7).ToString("yyyy-MM-dd"), previousTo = localStart.AddDays(-1).ToString("yyyy-MM-dd"),
            timeZone = "Asia/Ho_Chi_Minh", groupBy = grouping, current = Metrics(true), previous = Metrics(false), series,
            statuses = orderDays.Where(x => x.Day >= localStart).GroupBy(x => x.Status).Select(g => new { status = g.Key, count = g.Sum(x => x.Count) }),
            topProducts = top, generatedAt = DateTime.UtcNow };
    }
}
