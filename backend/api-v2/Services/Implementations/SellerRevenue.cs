using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

// One completed, paid order as the seller's revenue report sees it.
public sealed class SellerRevenueLine
{
    public int MaDonHang { get; init; }
    public int MaCuaHang { get; init; }
    // When the order became COMPLETED: the history row written in the same transaction as the status change.
    public DateTime CompletedAt { get; init; }
    // Seller PRODUCT revenue before refunds: DonHang.TienHang - DonHang.GiamGiaNguoiBan. Shipping is never in it (it is not
    // the seller's money), a voucher the seller funds lowers it, a voucher the platform funds does not (the platform tops
    // that part up). Uses the order's own snapshots, never today's promotions.
    public decimal ProductRevenue { get; init; }
    // What the wallet ledger already took back from the seller for refunds of this order (TRU_HOAN_TIEN lines, booked only
    // when a refund succeeds): the same economic quantity as ProductRevenue, so the two subtract cleanly.
    public decimal Refunded { get; init; }
    public decimal NetRevenue => ProductRevenue - Refunded;
}

// The single definition of "seller revenue" for reports. It is deliberately NOT DonHang.TongTien (that is what the buyer
// paid: goods - all discounts + shipping) and NOT the wallet balance (that is after commission). Reports only; the
// settlement and the wallet ledger are not touched and not read for the base figure.
//
//   revenue(order) = TienHang - GiamGiaNguoiBan - refunds the ledger reversed for that order
//   counted when:  order COMPLETED and PAID, on the day it became COMPLETED
public static class SellerRevenue
{
    public static IQueryable<SellerRevenueLine> Lines(V2DbContext db) => Lines(db, null);

    public static IQueryable<SellerRevenueLine> Lines(V2DbContext db, int? storeId)
    {
        var orders = db.DonHang.AsNoTracking().Where(o => o.TrangThaiDonHang == "COMPLETED" && o.TrangThaiThanhToan == "PAID");
        if (storeId.HasValue)
        {
            orders = orders.Where(o => o.MaCuaHang == storeId.Value);
        }

        var completions = from h in db.LichSuDonHang
                          join o in orders on h.MaDonHang equals o.MaDonHang
                          where h.TrangThaiMoi == "COMPLETED"
                          group h by h.MaDonHang into g
                          select new { Id = g.Key, At = g.Max(x => x.ThoiGian) };

        var refunds = from ledger in db.SoCaiVi
            join refund in db.HoanTien on ledger.MaHoanTien equals refund.MaHoanTien
            join line in db.ChiTietDonHang on refund.MaChiTietDonHang equals line.MaChiTietDonHang
            join o in orders on line.MaDonHang equals o.MaDonHang
            where ledger.LoaiBut == "TRU_HOAN_TIEN"
            group ledger by line.MaDonHang into g
            select new { Id = g.Key, Amount = -g.Sum(x => x.SoTien) };

        // Pre-aggregate each one-to-many relation before joining, so history/refunds cannot multiply orders.
        return from order in orders
            join completion in completions on order.MaDonHang equals completion.Id
            join refund in refunds on order.MaDonHang equals refund.Id into refundJoin
            from refund in refundJoin.DefaultIfEmpty()
            select new SellerRevenueLine
            {
                MaDonHang = order.MaDonHang, MaCuaHang = order.MaCuaHang,
                CompletedAt = completion.At, ProductRevenue = order.TienHang - order.GiamGiaNguoiBan,
                Refunded = (decimal?)refund.Amount ?? 0m
            };
    }

    // The same figure as the sum of every line's NetRevenue, for a store, over all time, as two plain aggregates (SQL Server
    // cannot SUM over a projection that itself holds subquery aggregates).
    public static async Task<decimal> Total(V2DbContext db, int storeId, CancellationToken ct)
    {
        var counted = db.DonHang.AsNoTracking().Where(o => o.MaCuaHang == storeId && o.TrangThaiDonHang == "COMPLETED" && o.TrangThaiThanhToan == "PAID"
            && db.LichSuDonHang.Any(h => h.MaDonHang == o.MaDonHang && h.TrangThaiMoi == "COMPLETED"));
        var product = await counted.SumAsync(o => (decimal?)(o.TienHang - o.GiamGiaNguoiBan), ct) ?? 0m;
        var refunded = await (from l in db.SoCaiVi.AsNoTracking()
                              join r in db.HoanTien on l.MaHoanTien equals r.MaHoanTien
                              join c in db.ChiTietDonHang on r.MaChiTietDonHang equals c.MaChiTietDonHang
                              join o in counted on c.MaDonHang equals o.MaDonHang
                              where l.LoaiBut == "TRU_HOAN_TIEN"
                              select (decimal?)(-l.SoTien)).SumAsync(ct) ?? 0m;
        return product - refunded;
    }
}
