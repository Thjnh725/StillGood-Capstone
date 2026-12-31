using Microsoft.EntityFrameworkCore;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class PlatformLedgerService(V2DbContext db) : IPlatformLedgerService
{
    private static void Authorize(RequestActor actor) => Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);

    // A refund line has no MaDonHang of its own (so several partial refunds of one order never collide on the
    // unique (order, type) index); its order is the one that owns the refunded order line.
    // Projection target (EF cannot translate a ValueTuple constructor).
    private sealed class LedgerRow
    {
        public SoCaiSan Line { get; set; } = null!;
        public int? Order { get; set; }
    }

    private IQueryable<LedgerRow> WithOrder() =>
        from l in db.SoCaiSan.AsNoTracking()
        select new LedgerRow
        {
            Line = l,
            Order = l.MaDonHang ?? (from h in db.HoanTien
                                    join c in db.ChiTietDonHang on h.MaChiTietDonHang equals c.MaChiTietDonHang
                                    where h.MaHoanTien == l.MaHoanTien
                                    select (int?)c.MaDonHang).FirstOrDefault(),
        };

    public async Task<object> List(RequestActor actor, PlatformLedgerQuery f, CancellationToken ct)
    {
        Authorize(actor);
        var q = WithOrder();
        if (f.MaDonHang is int order)
            q = q.Where(x => x.Order == order);
        if (!string.IsNullOrWhiteSpace(f.LoaiBut))
            q = q.Where(x => x.Line.LoaiBut == f.LoaiBut);
        if (f.TuNgay is DateTime from)
            q = q.Where(x => x.Line.ThoiGian >= from);
        if (f.DenNgay is DateTime to)
            q = q.Where(x => x.Line.ThoiGian <= to);
        // "Promotion" means every line of every order that used the promotion, not just the subsidy line.
        var promotion = f.MaKhuyenMai;
        if (promotion == null && !string.IsNullOrWhiteSpace(f.Ma))
        {
            var code = f.Ma.Trim().ToUpperInvariant();
            promotion = await db.KhuyenMai.Where(k => k.Ma == code).Select(k => (int?)k.MaKhuyenMai).FirstOrDefaultAsync(ct) ?? -1;
        }
        if (promotion is int promo)
            q = q.Where(x => db.SuDungKhuyenMai.Any(u => u.MaDonHang == x.Order && u.MaKhuyenMai == promo));

        var totals = await q.GroupBy(x => x.Line.LoaiBut).Select(g => new { LoaiBut = g.Key, SoTien = g.Sum(x => x.Line.SoTien), SoDong = g.Count() }).ToListAsync(ct);
        var total = totals.Sum(x => x.SoDong);
        var page = Math.Max(1, f.Page);
        var rows = await q.OrderByDescending(x => x.Line.MaButToan).Skip((page - 1) * f.PageSize).Take(f.PageSize)
            .Select(x => new
            {
                x.Line.MaButToan,
                x.Line.LoaiBut,
                x.Line.SoTien,
                x.Line.ThoiGian,
                MaDonHang = x.Order,
                x.Line.MaCuaHang,
                x.Line.MaHoanTien,
                x.Line.MaKhuyenMai,
                x.Line.GhiChu,
                TenCuaHang = db.CuaHang.Where(s => s.MaCuaHang == x.Line.MaCuaHang).Select(s => s.TenCuaHang).FirstOrDefault(),
                Vouchers = (from u in db.SuDungKhuyenMai
                            join k in db.KhuyenMai on u.MaKhuyenMai equals k.MaKhuyenMai
                            where u.MaDonHang == x.Order
                            select k.Ma).ToList(),
            }).ToListAsync(ct);
        long Sum(params string[] types) => (long)totals.Where(t => types.Contains(t.LoaiBut)).Sum(t => t.SoTien);
        return new
        {
            items = rows,
            total,
            page,
            pageSize = f.PageSize,
            // Money in is positive, money out negative, from the platform's point of view.
            summary = new
            {
                taiTroKhuyenMai = Sum("TAI_TRO_KHUYEN_MAI"),
                thuHoiTaiTro = Sum("HOAN_TRO_GIA_SAN"),
                hoaHong = Sum("HOA_HONG"),
                hoanHoaHong = Sum("HOAN_HOA_HONG"),
                phiThanhToanSanChiu = Sum("PHI_THANH_TOAN"),
                rong = (long)totals.Sum(t => t.SoTien),
                theoLoai = totals.Select(t => new { loaiBut = t.LoaiBut, soTien = t.SoTien, soDong = t.SoDong }),
            },
        };
    }

    public async Task<object> Detail(RequestActor actor, long id, CancellationToken ct)
    {
        Authorize(actor);
        var row = await WithOrder().Where(x => x.Line.MaButToan == id).Select(x => new { x.Line, x.Order }).SingleOrDefaultAsync(ct)
            ?? throw new ApiException(404, "Không tìm thấy bút toán.");
        var line = row.Line;
        object? order = null, refund = null;
        var vouchers = new List<object>();
        var sellerLedger = new List<object>();
        var platformLedger = new List<object>();
        object? reconcile = null;
        object? summary = null;
        var refunds = new List<object>();
        if (row.Order is int orderId)
        {
            var o = await db.DonHang.AsNoTracking().SingleAsync(x => x.MaDonHang == orderId, ct);
            var payment = await db.GiaoDichThanhToan.AsNoTracking().Where(x => x.MaNhomDonHang == o.MaNhomDonHang).Select(x => x.PhuongThuc).FirstOrDefaultAsync(ct);
            var storeName = await db.CuaHang.Where(s => s.MaCuaHang == o.MaCuaHang).Select(s => s.TenCuaHang).FirstOrDefaultAsync(ct);
            order = new
            {
                o.MaDonHang, o.MaCuaHang, tenCuaHang = storeName, o.TrangThaiDonHang, o.TrangThaiThanhToan, phuongThucThanhToan = payment,
                o.TienHang, o.PhiVanChuyen, o.GiamGia, o.GiamGiaNguoiBan, o.GiamGiaSan, o.TongTien,
                khachTraTienHang = o.TienHang - o.GiamGia,
            };
            vouchers = (await (from u in db.SuDungKhuyenMai.AsNoTracking()
                               join k in db.KhuyenMai.AsNoTracking() on u.MaKhuyenMai equals k.MaKhuyenMai
                               where u.MaDonHang == orderId
                               select new
                               {
                                   k.MaKhuyenMai, k.Ma, k.TenChuongTrinh, k.PhamVi, k.NguonTaiTro, k.LoaiGiam, k.GiaTri,
                                   u.SoTienGiam, u.SoTienGiamNguoiBan, u.SoTienGiamSan, trangThaiSuDung = u.TrangThai,
                               }).ToListAsync(ct)).Cast<object>().ToList();
            var seller = await db.SoCaiVi.AsNoTracking().Where(x => x.MaDonHang == orderId).OrderBy(x => x.MaButToan).ToListAsync(ct);
            sellerLedger = seller.Select(x => (object)new { x.MaButToan, x.LoaiBut, x.SoTien, x.GhiChu, x.ThoiGian }).ToList();
            var platform = await db.SoCaiSan.AsNoTracking().Where(x => x.MaDonHang == orderId).OrderBy(x => x.MaButToan).ToListAsync(ct);
            platformLedger = platform.Select(x => (object)new { x.MaButToan, x.LoaiBut, x.SoTien, x.GhiChu, x.ThoiGian }).ToList();

            // Does the money add up from the booked lines alone? Buyer-paid goods + what the platform topped up
            // must equal what the seller was credited, plus commission, plus the gateway fee the seller bore.
            // GIAI_PHONG only moves money between the seller's own balances, so it is left out. Orders settled
            // before platform subsidies were booked will not balance and say so rather than pretend.
            var settled = seller.Any(x => x.LoaiBut == "TAM_GIU_DOANH_THU");
            if (settled)
            {
                var sellerNet = seller.Where(x => x.LoaiBut != "GIAI_PHONG").Sum(x => x.SoTien);
                var subsidy = -platform.Where(x => x.LoaiBut == "TAI_TRO_KHUYEN_MAI").Sum(x => x.SoTien);
                var commission = platform.Where(x => x.LoaiBut == "HOA_HONG").Sum(x => x.SoTien);
                var sellerFee = -seller.Where(x => x.LoaiBut == "PHI_THANH_TOAN").Sum(x => x.SoTien);
                var goodsPaid = o.TienHang - o.GiamGia;
                var platformFee = -platform.Where(x => x.LoaiBut == "PHI_THANH_TOAN").Sum(x => x.SoTien);
                var left = goodsPaid + subsidy;
                var right = sellerNet + commission + sellerFee;
                reconcile = new
                {
                    khachTraTienHang = goodsPaid,
                    sanTaiTro = subsidy,
                    sellerDuocGhiNhan = sellerNet,
                    hoaHong = commission,
                    phiCongSellerChiu = sellerFee,
                    phiCongSanChiu = platformFee,
                    veTrai = left,
                    vePhai = right,
                    // Spelled out so a mismatch shows by how much, not just that there is one.
                    chenhLech = left - right,
                    canBang = left == right,
                };
                var refundRows = await (from h in db.HoanTien.AsNoTracking()
                                        join c in db.ChiTietDonHang.AsNoTracking() on h.MaChiTietDonHang equals c.MaChiTietDonHang
                                        where c.MaDonHang == orderId
                                        select new { h.MaHoanTien, h.MaKhieuNai, h.SoLuongHoan, h.SoTienHoan, h.TrangThai }).ToListAsync(ct);
                var ids = refundRows.Select(r => (long?)r.MaHoanTien).ToList();
                var sellerRefundLines = await db.SoCaiVi.AsNoTracking().Where(x => ids.Contains(x.MaHoanTien)).ToListAsync(ct);
                var platformRefundLines = await db.SoCaiSan.AsNoTracking().Where(x => ids.Contains(x.MaHoanTien)).ToListAsync(ct);
                refunds = refundRows.Select(r => (object)new
                {
                    r.MaHoanTien, r.MaKhieuNai, r.SoLuongHoan, r.SoTienHoan, r.TrangThai,
                    nguoiBanBiTru = -sellerRefundLines.Where(x => x.MaHoanTien == r.MaHoanTien && x.LoaiBut == "TRU_HOAN_TIEN").Sum(x => x.SoTien),
                    hoaHongHoanLai = sellerRefundLines.Where(x => x.MaHoanTien == r.MaHoanTien && x.LoaiBut == "HOAN_HOA_HONG").Sum(x => x.SoTien),
                    sanThuHoiTaiTro = platformRefundLines.Where(x => x.MaHoanTien == r.MaHoanTien && x.LoaiBut == "HOAN_TRO_GIA_SAN").Sum(x => x.SoTien),
                }).ToList();
                var succeeded = refundRows.Where(r => r.TrangThai == "SUCCEEDED").Select(r => r.MaHoanTien).ToHashSet();
                var sellerAfterRefund = sellerNet + sellerRefundLines.Where(x => x.MaHoanTien != null && succeeded.Contains(x.MaHoanTien.Value)).Sum(x => x.SoTien);
                // The ten questions an auditor asks of one order, answered from the booked lines.
                summary = new
                {
                    khachTraTienHang = goodsPaid,
                    phiVanChuyen = o.PhiVanChuyen,
                    khachTraTong = o.TongTien,
                    sellerChiuGiamGia = o.GiamGiaNguoiBan,
                    sanChiuGiamGia = o.GiamGiaSan,
                    hoaHong = commission,
                    phiCongThanhToan = sellerFee + platformFee,
                    ai_chiu_phi_cong = sellerFee > 0 ? "SELLER" : platformFee > 0 ? "PLATFORM" : "KHONG_CO_PHI",
                    sellerThucNhan = sellerNet,
                    sellerSauHoanTien = sellerAfterRefund,
                    coHoanTien = refundRows.Count > 0,
                    soLanHoanTien = refundRows.Count(r => r.TrangThai == "SUCCEEDED"),
                    coDaoNguoc = sellerRefundLines.Count > 0 || platformRefundLines.Count > 0,
                    canBang = left == right,
                    chenhLech = left - right,
                };
            }
        }
        if (line.MaHoanTien is long refundId)
        {
            var h = await db.HoanTien.AsNoTracking().SingleOrDefaultAsync(x => x.MaHoanTien == refundId, ct);
            if (h != null)
            {
                var seller = await db.SoCaiVi.AsNoTracking().Where(x => x.MaHoanTien == refundId).OrderBy(x => x.MaButToan).ToListAsync(ct);
                refund = new
                {
                    h.MaHoanTien, h.MaKhieuNai, h.MaChiTietDonHang, h.SoLuongHoan, h.SoTienHoan, h.TrangThai, h.LyDo,
                    soCaiNguoiBan = seller.Select(x => new { x.MaButToan, x.LoaiBut, x.SoTien, x.GhiChu }).ToList(),
                };
            }
        }
        return new
        {
            line = new { line.MaButToan, line.LoaiBut, line.SoTien, line.ThoiGian, line.MaCuaHang, line.MaKhuyenMai, line.MaHoanTien, line.GhiChu, maDonHang = row.Order },
            order, vouchers, sellerLedger, platformLedger, reconcile, summary, refunds, refund,
        };
    }
}
