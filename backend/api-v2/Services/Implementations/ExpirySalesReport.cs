using Microsoft.EntityFrameworkCore;

namespace StillGood.Api.V2.Services.Implementations;

public static class ExpirySalesReport
{
    // Counts completed-order quantities (gross sales, not net of returned goods).
    // NULL snapshots are explicitly unknown; no inference from today's lot record.
    public static async Task<object> ForOrders(V2DbContext db, IQueryable<DonHang> orders, CancellationToken ct)
    {
        var summary = await (from d in db.ChiTietDonHang.AsNoTracking()
            join o in orders on d.MaDonHang equals o.MaDonHang
            where o.TrangThaiDonHang == "COMPLETED"
            group d by 1 into g
            select new
            {
                soldUnits = g.Sum(x => x.SoLuong),
                nearExpirySoldUnits = g.Sum(x => x.MucDoCanHanLucBan == "LIGHT" || x.MucDoCanHanLucBan == "MEDIUM"
                    || x.MucDoCanHanLucBan == "URGENT" || x.MucDoCanHanLucBan == "SAME_DAY" ? x.SoLuong : 0),
                unknownExpirySoldUnits = g.Sum(x => x.MucDoCanHanLucBan == null ? x.SoLuong : 0),
            }).SingleOrDefaultAsync(ct);
        return summary ?? new { soldUnits = 0, nearExpirySoldUnits = 0, unknownExpirySoldUnits = 0 };
    }
}
