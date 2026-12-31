using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Promotions;
using StillGood.Api.V2.Domain;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class WalletService(V2DbContext db, ISettlementService settlement) : IWalletService
{
    private const decimal MinWithdraw = 200000m; // spec §3.3: "Số dư tối thiểu 200.000đ"
    private static readonly TimeSpan HoldWindow = TimeSpan.FromDays(7); // longest ComplaintPolicy window (3 days) plus the exception reports and replacement receipt; see WalletReleaseWorker

    private decimal CommissionRate => settlement.CommissionRate;

    private async Task<ViCuaHang> WalletFor(int maCuaHang, CancellationToken ct)
    {
        var wallet = db.ViCuaHang.Local.FirstOrDefault(x => x.MaCuaHang == maCuaHang)
            ?? await db.ViCuaHang.SingleOrDefaultAsync(x => x.MaCuaHang == maCuaHang, ct);
        if (wallet == null)
        {
            wallet = new ViCuaHang { MaCuaHang = maCuaHang };
            db.ViCuaHang.Add(wallet);
        }
        return wallet;
    }

    public async Task CreditCompleted(DonHang order, string phuongThucThanhToan, CancellationToken ct)
    {
        if (await db.SoCaiVi.AnyAsync(x => x.MaDonHang == order.MaDonHang && x.LoaiBut == "TAM_GIU_DOANH_THU", ct))
            return;
        // WalletService books; it does not decide. Every number comes from the settlement, which reads
        // the order's own financial snapshot (who funded which part of the discount).
        var s = settlement.ForOrder(order, phuongThucThanhToan);
        Guard.Require(s.Reconciles, "Settlement does not reconcile.", 500);
        db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "TAM_GIU_DOANH_THU", SoTien = s.Gross, MaDonHang = order.MaDonHang, GhiChu = $"Đơn #{order.MaDonHang} hoàn tất" });
        if (s.SellerDiscount > 0)
            db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "KHUYEN_MAI_NGUOI_BAN", SoTien = -s.SellerDiscount, MaDonHang = order.MaDonHang, GhiChu = "Khuyến mãi do cửa hàng tài trợ" });
        db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "HOA_HONG", SoTien = -s.CommissionAmount, MaDonHang = order.MaDonHang, GhiChu = $"Hoa hồng {settlement.CommissionRate:P0} trên {s.CommissionBase:N0}đ" });
        if (s.PaymentFeeChargedToSeller > 0)
            db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "PHI_THANH_TOAN", SoTien = -s.PaymentFeeChargedToSeller, MaDonHang = order.MaDonHang, GhiChu = $"Phí cổng thanh toán trên {s.PaymentFeeBase:N0}đ" });

        // Platform side of the same order, so what the platform funds and earns is on the books.
        if (s.PlatformSubsidy > 0)
        {
            var codes = await (from u in db.SuDungKhuyenMai join k in db.KhuyenMai on u.MaKhuyenMai equals k.MaKhuyenMai
                               where u.MaDonHang == order.MaDonHang && u.SoTienGiamSan > 0 select new { k.MaKhuyenMai, k.Ma }).ToListAsync(ct);
            db.SoCaiSan.Add(new SoCaiSan { LoaiBut = "TAI_TRO_KHUYEN_MAI", SoTien = -s.PlatformSubsidy, MaDonHang = order.MaDonHang, MaCuaHang = order.MaCuaHang,
                MaKhuyenMai = codes.FirstOrDefault()?.MaKhuyenMai, GhiChu = $"Sàn tài trợ khuyến mãi {string.Join(", ", codes.Select(c => c.Ma))}" });
        }
        db.SoCaiSan.Add(new SoCaiSan { LoaiBut = "HOA_HONG", SoTien = s.CommissionAmount, MaDonHang = order.MaDonHang, MaCuaHang = order.MaCuaHang, GhiChu = $"Hoa hồng trên {s.CommissionBase:N0}đ" });
        if (s.PaymentFeeAmount > 0 && s.PaymentFeeChargedToSeller == 0)
            db.SoCaiSan.Add(new SoCaiSan { LoaiBut = "PHI_THANH_TOAN", SoTien = -s.PaymentFeeAmount, MaDonHang = order.MaDonHang, MaCuaHang = order.MaCuaHang, GhiChu = "Sàn chịu phí cổng thanh toán" });

        var wallet = await WalletFor(order.MaCuaHang, ct);
        wallet.SoDuTamGiu += s.SellerReceivable;
        wallet.CapNhatLuc = DateTime.UtcNow;
    }

    public async Task DebitRefund(HoanTien refund, CancellationToken ct)
    {
        if (await db.SoCaiVi.AnyAsync(x => x.MaHoanTien == refund.MaHoanTien && x.LoaiBut == "TRU_HOAN_TIEN", ct))
            return;
        // A refund with no order line (late-payment reconciliation of an order that was cancelled
        // before it ever completed) has nothing credited to a seller, so there is nothing to take back.
        if (refund.MaChiTietDonHang == null)
            return;
        var line = await db.ChiTietDonHang.AsNoTracking().SingleAsync(x => x.MaChiTietDonHang == refund.MaChiTietDonHang, ct);
        var order = await db.DonHang.AsNoTracking().SingleAsync(x => x.MaDonHang == line.MaDonHang, ct);
        var ledger = await db.SoCaiVi.AsNoTracking().Where(x => x.MaDonHang == order.MaDonHang).ToListAsync(ct);
        var revenue = ledger.Where(x => x.LoaiBut == "TAM_GIU_DOANH_THU").Sum(x => x.SoTien);
        if (revenue <= 0)
        {
            // never settled: the seller was never credited, so nothing to debit (a complaint fee still applies at tier 2)
            if (refund.MaKhieuNai is int unsettledComplaint)
                await ChargeComplaintFee(unsettledComplaint, order.MaCuaHang, refund.MaHoanTien, ct);
            return;
        }
        var sellerPromo = -ledger.Where(x => x.LoaiBut == "KHUYEN_MAI_NGUOI_BAN").Sum(x => x.SoTien);
        var commission = -ledger.Where(x => x.LoaiBut == "HOA_HONG").Sum(x => x.SoTien);
        var refundedBefore = await db.HoanTien.AsNoTracking().Where(x => x.MaChiTietDonHang == line.MaChiTietDonHang && x.MaHoanTien != refund.MaHoanTien && x.TrangThai == "SUCCEEDED")
            .SumAsync(x => (int?)x.SoLuongHoan, ct) ?? 0;
        // Reverse what was actually booked, in proportion to what is being refunded: see RefundReversalCalculator.
        var r = RefundReversalCalculator.Compute(new RefundReversalInput(line.SoLuong, refundedBefore, refund.SoLuongHoan ?? 0, line.DonGia,
            line.GiamGiaNguoiBan, line.GiamGiaSan, refund.SoTienHoan, revenue - sellerPromo, commission, sellerPromo > 0));
        db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "TRU_HOAN_TIEN", SoTien = -r.SellerRevenueReversal, MaHoanTien = refund.MaHoanTien, MaKhieuNai = refund.MaKhieuNai,
            GhiChu = $"Hoàn tiền khiếu nại #{refund.MaKhieuNai}: khách nhận {r.BuyerRefund:N0}đ" + (r.PlatformSubsidyReversal > 0 ? $", gồm {r.PlatformSubsidyReversal:N0}đ sàn đã tài trợ" : "") });
        if (r.CommissionReversal > 0)
            db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "HOAN_HOA_HONG", SoTien = r.CommissionReversal, MaHoanTien = refund.MaHoanTien, GhiChu = "Hoàn hoa hồng phần hàng đã hoàn" });
        // The platform recovers the subsidy it paid only if it was booked as one (orders settled
        // before platform subsidies were recorded have no TAI_TRO_KHUYEN_MAI line to reverse).
        if (r.PlatformSubsidyReversal > 0 && await db.SoCaiSan.AnyAsync(x => x.MaDonHang == order.MaDonHang && x.LoaiBut == "TAI_TRO_KHUYEN_MAI", ct))
            db.SoCaiSan.Add(new SoCaiSan { LoaiBut = "HOAN_TRO_GIA_SAN", SoTien = r.PlatformSubsidyReversal, MaCuaHang = order.MaCuaHang, MaHoanTien = refund.MaHoanTien, GhiChu = $"Thu hồi tài trợ khuyến mãi, đơn #{order.MaDonHang}" });
        if (r.CommissionReversal > 0)
            db.SoCaiSan.Add(new SoCaiSan { LoaiBut = "HOAN_HOA_HONG", SoTien = -r.CommissionReversal, MaCuaHang = order.MaCuaHang, MaHoanTien = refund.MaHoanTien, GhiChu = $"Hoàn hoa hồng, đơn #{order.MaDonHang}" });
        var wallet = await WalletFor(order.MaCuaHang, ct);
        // Allowed to go negative per spec §3.2: a shortfall is carried into
        // the next payout rather than blocked here.
        wallet.SoDuTamGiu -= r.SellerDebit;
        wallet.CapNhatLuc = DateTime.UtcNow;
        // The complaint fee is booked once per complaint (and never at tier 1) by ChargeComplaintFee.
        if (refund.MaKhieuNai is int maKhieuNai)
            await ChargeComplaintFee(maKhieuNai, order.MaCuaHang, refund.MaHoanTien, ct);
    }

    // §5.4: phí xử lý khiếu nại, đề xuất 10.000đ — bù chi phí xử lý, không phải phạt.
    // Tính một lần cho mỗi khiếu nại, dù được hoàn tiền nhiều lần hay xử lý bằng đổi sản phẩm.
    public async Task ChargeComplaintFee(int maKhieuNai, int maCuaHang, long? maHoanTien, CancellationToken ct)
    {
        // A tier-1 request settled between buyer and seller is never charged; only a complaint decided by an admin is.
        if (await db.KhieuNai.AnyAsync(x => x.MaKhieuNai == maKhieuNai && x.Tang == 1, ct))
            return;
        const string loai = "PHI_XU_LY_KHIEU_NAI";
        // Dòng phí cũ (trước khi có cột MaKhieuNai) chỉ gắn với hoàn tiền, nên đối chiếu cả hai đường.
        var charged = db.SoCaiVi.Local.Any(x => x.LoaiBut == loai && x.MaKhieuNai == maKhieuNai)
            || await db.SoCaiVi.AnyAsync(x => x.LoaiBut == loai && (x.MaKhieuNai == maKhieuNai
                || (x.MaHoanTien != null && db.HoanTien.Any(h => h.MaHoanTien == x.MaHoanTien && h.MaKhieuNai == maKhieuNai))), ct);
        if (charged)
            return;
        const decimal complaintFee = 10000m;
        db.SoCaiVi.Add(new SoCaiVi
        {
            MaCuaHang = maCuaHang,
            LoaiBut = loai,
            SoTien = -complaintFee,
            MaHoanTien = maHoanTien,
            MaKhieuNai = maKhieuNai,
            GhiChu = $"Phí xử lý khiếu nại #{maKhieuNai}",
        });
        var wallet = await WalletFor(maCuaHang, ct);
        wallet.SoDuTamGiu -= complaintFee;
        wallet.CapNhatLuc = DateTime.UtcNow;
    }

    public async Task ReleaseEligible(DateTime now, CancellationToken ct)
    {
        var cutoff = now - HoldWindow;
        var closedStatuses = new[] { "CLOSED", "RESOLVED", "REJECTED" };
        var candidates = await db.DonHang.AsNoTracking()
            .Where(o => o.TrangThaiDonHang == "COMPLETED" &&
                db.SoCaiVi.Any(l => l.MaDonHang == o.MaDonHang && l.LoaiBut == "TAM_GIU_DOANH_THU" && l.ThoiGian <= cutoff) &&
                !db.SoCaiVi.Any(l => l.MaDonHang == o.MaDonHang && l.LoaiBut == "GIAI_PHONG"))
            .OrderBy(o => o.MaCuaHang).ThenBy(o => o.MaDonHang)
            .Select(o => new { o.MaDonHang, o.MaCuaHang }).ToListAsync(ct);
        foreach (var order in candidates)
        {
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            var store = await StorePayoutPolicy.Lock(db, order.MaCuaHang, ct);
            if (StorePayoutPolicy.IsFrozen(store)) continue;
            // Recheck after acquiring the shared store lock: candidates may be stale when
            // another worker, a refund or a sanction committed while this worker waited.
            if (!await db.DonHang.AnyAsync(o => o.MaDonHang == order.MaDonHang && o.TrangThaiDonHang == "COMPLETED", ct) ||
                !await db.SoCaiVi.AnyAsync(l => l.MaDonHang == order.MaDonHang && l.LoaiBut == "TAM_GIU_DOANH_THU" && l.ThoiGian <= cutoff, ct) ||
                await db.SoCaiVi.AnyAsync(l => l.MaDonHang == order.MaDonHang && l.LoaiBut == "GIAI_PHONG", ct)) continue;
            var lines = db.ChiTietDonHang.Where(l => l.MaDonHang == order.MaDonHang).Select(l => l.MaChiTietDonHang);
            if (await db.KhieuNai.AnyAsync(c => lines.Contains(c.MaChiTietDonHang) && !closedStatuses.Contains(c.TrangThai), ct) ||
                await db.HoanTien.AnyAsync(h => h.MaChiTietDonHang != null && lines.Contains(h.MaChiTietDonHang.Value) &&
                    FeedbackRules.RefundInFlight.Contains(h.TrangThai), ct)) continue;
            // Refund/complaint ledger rows link through MaHoanTien/MaKhieuNai, not
            // MaDonHang (the per-order unique index forbids multiple partial refunds).
            var net = await db.SoCaiVi.Where(l => l.MaCuaHang == order.MaCuaHang &&
                (l.MaDonHang == order.MaDonHang ||
                 db.HoanTien.Any(h => h.MaHoanTien == l.MaHoanTien && h.MaChiTietDonHang != null && lines.Contains(h.MaChiTietDonHang.Value)) ||
                 db.KhieuNai.Any(c => c.MaKhieuNai == l.MaKhieuNai && lines.Contains(c.MaChiTietDonHang))))
                .SumAsync(l => l.SoTien, ct);
            if (net <= 0) continue;
            db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = order.MaCuaHang, LoaiBut = "GIAI_PHONG", SoTien = net, MaDonHang = order.MaDonHang, GhiChu = "Hết thời gian giữ, giải phóng số dư" });
            // Always read a fresh wallet inside this transaction (one context can process
            // several candidates, with other requests committing between candidates).
            var cached = db.ViCuaHang.Local.FirstOrDefault(w => w.MaCuaHang == order.MaCuaHang);
            if (cached != null) db.Entry(cached).State = EntityState.Detached;
            var wallet = await WalletFor(order.MaCuaHang, ct);
            wallet.SoDuTamGiu -= net;
            wallet.SoDuKhaDung += net;
            wallet.CapNhatLuc = now;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
    }

    private async Task<List<int>> SellerStoreIds(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Seller", "Chỉ người bán có ví.", 403);
        return await db.CuaHang.Where(s => s.MaNguoiBan == actor.Id).OrderBy(s => s.MaCuaHang).Select(s => s.MaCuaHang).ToListAsync(ct);
    }

    public async Task<object> Get(RequestActor actor, CancellationToken ct, int? storeId = null)
    {
        var storeIds = await SellerStoreIds(actor, ct);
        if (storeId.HasValue)
        {
            Guard.Require(storeIds.Contains(storeId.Value), "Không tìm thấy cửa hàng của bạn.", 404);
            storeIds = [storeId.Value];
        }
        var stores = await db.CuaHang.AsNoTracking().Where(s => storeIds.Contains(s.MaCuaHang)).OrderBy(s => s.MaCuaHang).ToListAsync(ct);
        var withdrawalStore = stores.FirstOrDefault();
        var payoutBlocked = withdrawalStore != null && StorePayoutPolicy.IsFrozen(withdrawalStore);
        var wallets = await db.ViCuaHang.AsNoTracking().Where(x => storeIds.Contains(x.MaCuaHang)).ToListAsync(ct);
        var ledger = await db.SoCaiVi.AsNoTracking().Where(x => storeIds.Contains(x.MaCuaHang))
            .OrderByDescending(x => x.MaButToan).ToListAsync(ct);
        return new
        {
            soDuKhaDung = wallets.Sum(x => x.SoDuKhaDung),
            soDuTamGiu = wallets.Sum(x => x.SoDuTamGiu),
            commissionRate = CommissionRate,
            paymentFeePayer = settlement.PaymentFeePayerName,
            paymentFeeRate = settlement.GatewayFeeRate,
            payoutBlocked,
            payoutBlockReason = payoutBlocked ? StorePayoutPolicy.BlockedMessage : null,
            khoaDen = payoutBlocked ? withdrawalStore!.KhoaDen : null,
            lyDoKhoa = payoutBlocked ? withdrawalStore!.LyDoKhoa : null,
            withdrawalStoreId = withdrawalStore?.MaCuaHang,
            ledger,
        };
    }

    public async Task<RutTien> RequestWithdraw(RequestActor actor, WithdrawRequest r, CancellationToken ct)
    {
        var storeIds = await SellerStoreIds(actor, ct);
        Guard.Require(storeIds.Count > 0, "Chưa có cửa hàng.", 409);
        var maCuaHang = r.MaCuaHang ?? storeIds[0];
        Guard.Require(storeIds.Contains(maCuaHang), "Không tìm thấy cửa hàng của bạn.", 404);
        Guard.Require(r.SoTien >= MinWithdraw, $"Số tiền rút tối thiểu {MinWithdraw:N0}đ.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        StorePayoutPolicy.RequirePayoutAllowed(await StorePayoutPolicy.Lock(db, maCuaHang, ct));
        Guard.Require(!await db.RutTien.AnyAsync(x => x.MaCuaHang == maCuaHang && x.TrangThai == "CHO_DUYET", ct), "Đang có một yêu cầu rút tiền chờ duyệt.", 409);
        var wallet = await db.ViCuaHang.SingleOrDefaultAsync(x => x.MaCuaHang == maCuaHang, ct);
        Guard.Require(wallet != null && wallet.SoDuKhaDung >= r.SoTien, "Số dư khả dụng không đủ.", 409);
        var withdraw = new RutTien { MaCuaHang = maCuaHang, SoTien = r.SoTien, TaiKhoanNganHang = r.TaiKhoanNganHang };
        db.RutTien.Add(withdraw);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return withdraw;
    }

    public async Task<object> AdminWithdrawals(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);
        var rows = await (from w in db.RutTien.AsNoTracking()
                       join s in db.CuaHang.AsNoTracking() on w.MaCuaHang equals s.MaCuaHang
                       orderby w.MaRutTien descending
                       select new { w, store = s }).ToListAsync(ct);
        return rows.Select(row => new { row.w, tenCuaHang = row.store.TenCuaHang,
            payoutBlocked = StorePayoutPolicy.IsFrozen(row.store), row.store.KhoaDen, row.store.LyDoKhoa }).ToArray();
    }

    public async Task<object> AdminWithdrawalsPage(RequestActor actor, string status, int page, int pageSize, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);
        Guard.Require(status is "ALL" or "CHO_DUYET" or "DA_CHI" or "TU_CHOI", "Trạng thái lọc không hợp lệ.");
        Guard.Require(page >= 1 && pageSize is >= 1 and <= 100, "Phân trang không hợp lệ.");
        var query = db.RutTien.AsNoTracking();
        var counts = await query.GroupBy(w => w.TrangThai).Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Status, x => x.Count, ct);
        counts["ALL"] = counts.Values.Sum();
        var total = counts.GetValueOrDefault(status);
        if (status != "ALL") query = query.Where(w => w.TrangThai == status);
        page = Math.Min(page, Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)));
        var rows = await (from w in query.OrderByDescending(w => w.MaRutTien).Skip((page - 1) * pageSize).Take(pageSize)
            join s in db.CuaHang.AsNoTracking() on w.MaCuaHang equals s.MaCuaHang
            orderby w.MaRutTien descending
            select new { w, store = s }).ToListAsync(ct);
        return new { page, pageSize, total, counts, items = rows.Select(row => new { row.w, tenCuaHang = row.store.TenCuaHang,
            payoutBlocked = StorePayoutPolicy.IsFrozen(row.store), row.store.KhoaDen, row.store.LyDoKhoa }).ToArray() };
    }

    public async Task DecideWithdraw(RequestActor actor, int id, WithdrawDecisionRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);
        Guard.Require(r.TrangThai is "DA_CHI" or "TU_CHOI", "Invalid withdrawal decision.");
        var storeId = await db.RutTien.AsNoTracking().Where(w => w.MaRutTien == id).Select(w => (int?)w.MaCuaHang).SingleOrDefaultAsync(ct)
            ?? throw new ApiException(404, "Withdraw request not found.");
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        StorePayoutPolicy.RequirePayoutAllowed(await StorePayoutPolicy.Lock(db, storeId, ct));
        var withdraw = await db.RutTien.SingleOrDefaultAsync(x => x.MaRutTien == id, ct) ?? throw new ApiException(404, "Withdraw request not found.");
        Guard.Require(withdraw.TrangThai == "CHO_DUYET", "Yêu cầu đã được xử lý.", 409);
        // Older requests reserved funds when submitted. Reconcile their existing
        // withdrawal entries so either decision also works before/after migration.
        var booked = await db.SoCaiVi.Where(l => l.MaRutTien == id && l.MaCuaHang == storeId && l.LoaiBut == "RUT_TIEN")
            .SumAsync(l => (decimal?)l.SoTien, ct) ?? 0;
        Guard.Require(booked >= -withdraw.SoTien && booked <= 0, "Bút toán rút tiền không hợp lệ, cần đối soát.", 409);
        var adjustment = (r.TrangThai == "DA_CHI" ? -withdraw.SoTien : 0) - booked;
        var wallet = await db.ViCuaHang.SingleAsync(x => x.MaCuaHang == storeId, ct);
        Guard.Require(adjustment >= 0 || wallet.SoDuKhaDung >= -adjustment, "Số dư khả dụng không đủ để xác nhận chi trả.", 409);
        // This is the last payout boundary currently implemented: recording a manual
        // transfer. No bank payout client exists here. Keep the store lock through commit;
        // any future automated transfer must enforce this same guard at execution time.
        withdraw.TrangThai = r.TrangThai;
        withdraw.GhiChu = r.GhiChu;
        withdraw.ThoiGianXuLy = DateTime.UtcNow;
        withdraw.MaNhanVienXuLy = actor.Id;
        if (adjustment != 0)
        {
            db.SoCaiVi.Add(new SoCaiVi { MaCuaHang = withdraw.MaCuaHang, LoaiBut = "RUT_TIEN", SoTien = adjustment, MaRutTien = withdraw.MaRutTien,
                GhiChu = r.TrangThai == "DA_CHI" ? "Xác nhận đã chi tiền rút" : "Từ chối yêu cầu rút tiền, hoàn lại khoản đã giữ trước đây" });
            wallet.SoDuKhaDung += adjustment;
            wallet.CapNhatLuc = DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
