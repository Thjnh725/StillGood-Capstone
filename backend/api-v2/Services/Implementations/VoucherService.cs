using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Promotions;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class VoucherService(V2DbContext db, INotificationService notifications) : IVoucherService
{
    private readonly record struct LineInfo(int MaLo, int MaCuaHang, decimal ThanhTien, int Grams = 0);

    private async Task<List<LineInfo>> ResolveCartLines(int buyerId, List<int> maLoList, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var cart = await db.GioHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaNguoiMua == buyerId, ct);
        if (cart == null)
            return [];
        var items = await (from item in db.ChiTietGioHang.AsNoTracking()
            join lot in db.LoSanPham.AsNoTracking() on item.MaLo equals lot.MaLo
            join product in db.SanPham.AsNoTracking() on lot.MaSanPham equals product.MaSanPham
            where item.MaGioHang == cart.MaGioHang && maLoList.Contains(item.MaLo)
            select new { item.MaLo, item.SoLuong, Lot = lot, Product = product }).ToListAsync(ct);
        var result = new List<LineInfo>();
        foreach (var item in items)
        {
            var price = Pricing.Calculate(item.Product, item.Lot, now);
            // Keep the same 500g fallback as shipment pricing.
            result.Add(new LineInfo(item.MaLo, item.Product.MaCuaHang, price.GiaBan * item.SoLuong,
                (item.Product.TrongLuongGram ?? 500) * item.SoLuong));
        }
        return result;
    }

    // The checks every code goes through, whatever it discounts: it exists, is active and in its dates, still has
    // capacity and this buyer has not used it up.
    private async Task<(KhuyenMai? Voucher, string? Error)> LoadUsable(int buyerId, string ma, CancellationToken ct, bool forUpdate = false)
    {
        var now = DateTime.UtcNow;
        var code = ma.Trim().ToUpperInvariant();
        // When reserving, take the row lock up front. Two checkouts racing for the same voucher then queue up
        // here instead of both reading it and deadlocking on the later UPDATE; the second one wakes up, sees the
        // slot gone, and is refused with a plain "exhausted" message.
        var voucher = forUpdate
            ? await db.KhuyenMai.FromSqlInterpolated($"SELECT * FROM dbo.KhuyenMai WITH (UPDLOCK, HOLDLOCK) WHERE Ma = {code}").AsNoTracking().SingleOrDefaultAsync(ct)
            : await db.KhuyenMai.AsNoTracking().SingleOrDefaultAsync(x => x.Ma == code, ct);
        if (voucher == null)
            return (null, "Mã khuyến mãi không tồn tại.");
        if (voucher.TrangThai != "ACTIVE")
            return (voucher, "Mã khuyến mãi đã ngừng hoạt động.");
        if (now < voucher.HieuLucTu || now > voucher.HieuLucDen)
            return (voucher, "Mã khuyến mãi chưa bắt đầu hoặc đã hết hạn.");
        // Held slots count: a MoMo checkout that has not paid yet still occupies its slot.
        if (voucher.SoLuong.HasValue && voucher.SoLuongDaDung + voucher.SoLuongDangGiu >= voucher.SoLuong)
            return (voucher, "Mã khuyến mãi đã hết lượt sử dụng.");
        var used = await db.SuDungKhuyenMai.Where(x => x.MaKhuyenMai == voucher.MaKhuyenMai && x.MaNguoiMua == buyerId && x.TrangThai != "RELEASED")
            .Select(x => x.MaNhomDonHang).Distinct().CountAsync(ct);
        if (used >= voucher.MoiNguoiToiDa)
            return (voucher, "Bạn đã dùng hết lượt cho mã này.");
        return (voucher, null);
    }

    // Discount on goods. A free-shipping code is refused here: it has nothing to take off the goods.
    private async Task<List<LineInfo>> EligibleLines(KhuyenMai voucher, IReadOnlyList<LineInfo> lines, CancellationToken ct)
    {
        var scoped = lines.Where(x => voucher.PhamVi != "CUA_HANG" || x.MaCuaHang == voucher.MaCuaHang).ToList();
        if (string.IsNullOrEmpty(voucher.NhomHanSuDung)) return scoped;
        var ids = scoped.Select(x => x.MaLo).ToArray();
        var expiry = await db.LoSanPham.AsNoTracking().Where(x => ids.Contains(x.MaLo))
            .ToListAsync(ct);
        var now = DateTime.UtcNow;
        var eligible = expiry.Where(x => VoucherExpiryScope.Matches(voucher.NhomHanSuDung, x.HanSuDung, now, StillGood.Api.V2.Domain.ExpiryValue.BusinessDate(x))).Select(x => x.MaLo).ToHashSet();
        return scoped.Where(x => eligible.Contains(x.MaLo)).ToList();
    }

    private async Task<(KhuyenMai? Voucher, string? Error, decimal Discount, Dictionary<int, decimal> PerStore, HashSet<int>? EligibleLotIds)> Evaluate(
        int buyerId, string ma, IReadOnlyList<LineInfo> lines, CancellationToken ct, bool forUpdate = false)
    {
        var (voucher, error) = await LoadUsable(buyerId, ma, ct, forUpdate);
        if (error != null)
            return (voucher, error, 0, [], null);
        if (voucher!.LoaiUuDai == "FREESHIP")
            return (voucher, "Đây là mã miễn phí vận chuyển, hãy chọn ở mục Miễn phí vận chuyển.", 0, [], null);

        var scoped = await EligibleLines(voucher, lines, ct);
        if (scoped.Count == 0)
            return (voucher, "Không có hàng thuộc phạm vi hoặc nhóm hạn dùng của mã này.", 0, [], null);
        var subtotal = scoped.Sum(x => x.ThanhTien);
        if (subtotal < voucher.DonToiThieu)
            return (voucher, $"Hàng đủ điều kiện cần tối thiểu {voucher.DonToiThieu:N0}đ để dùng mã này.", 0, [], null);

        var raw = voucher.LoaiGiam == "PHAN_TRAM"
            ? decimal.Round(subtotal * voucher.GiaTri / 100, 0, MidpointRounding.AwayFromZero)
            : voucher.GiaTri;
        var discount = Math.Min(raw, subtotal);
        if (voucher.LoaiGiam == "PHAN_TRAM" && voucher.GiamToiDa.HasValue)
            discount = Math.Min(discount, voucher.GiamToiDa.Value);

        // Spread over the stores by the value they contribute; the allocator makes the parts add back to
        // the discount to the đồng, so no store share is ever rounded away.
        var stores = scoped.GroupBy(x => x.MaCuaHang).Select(g => (Store: g.Key, Value: g.Sum(x => x.ThanhTien))).ToList();
        var shares = PromotionAllocator.Allocate(discount, stores.Select(x => x.Value).ToList());
        var perStore = new Dictionary<int, decimal>();
        for (var i = 0; i < stores.Count; i++)
            perStore[stores[i].Store] = shares[i];
        return (voucher, null, discount, perStore, string.IsNullOrEmpty(voucher.NhomHanSuDung) ? null : scoped.Select(x => x.MaLo).ToHashSet());
    }

    // Free-shipping code. `fees` is the shipping fee per DELIVERED store as the server computed it. The cover is
    // worked out on the whole order's fee and shared over the stores by fee, so a store's share never exceeds its fee.
    private async Task<(KhuyenMai? Voucher, string? Error, decimal Discount, Dictionary<int, decimal> PerStore)> EvaluateShipping(
        int buyerId, string ma, IReadOnlyList<LineInfo> goodsLines, IReadOnlyDictionary<int, decimal> fees, CancellationToken ct, bool forUpdate = false)
    {
        var (voucher, error) = await LoadUsable(buyerId, ma, ct, forUpdate);
        if (error != null)
            return (voucher, error, 0, []);
        if (voucher!.LoaiUuDai != "FREESHIP" || voucher.PhamVi != "SAN")
            return (voucher, "Đây không phải mã miễn phí vận chuyển.", 0, []);
        var totalFee = fees.Values.Sum();
        if (totalFee <= 0)
            return (voucher, "Đơn hàng chưa có phí vận chuyển để áp dụng mã này. Hãy chọn giao tận nơi và địa chỉ nhận hàng.", 0, []);
        var subtotal = goodsLines.Sum(x => x.ThanhTien);
        if (subtotal < voucher.DonToiThieu)
            return (voucher, $"Đơn hàng cần tối thiểu {voucher.DonToiThieu:N0}đ để dùng mã này.", 0, []);
        var covered = ShippingVoucherCalculator.Covered(voucher.LoaiGiam, voucher.GiaTri, voucher.GiamToiDa, totalFee);
        if (covered <= 0)
            return (voucher, "Mã này không giảm được phí vận chuyển của đơn hàng.", 0, []);
        var stores = fees.OrderBy(x => x.Key).ToList();
        var shares = ShippingVoucherCalculator.SplitByStore(covered, stores.Select(x => x.Value).ToList());
        var perStore = new Dictionary<int, decimal>();
        for (var i = 0; i < stores.Count; i++)
            perStore[stores[i].Key] = shares[i];
        return (voucher, null, covered, perStore);
    }

    // Shipping fee of each delivered store, from the buyer's own address and the cart weights; never from the client.
    private async Task<Dictionary<int, decimal>> QuoteFees(int buyerId, IReadOnlyList<LineInfo> lines, List<DeliveryChoice>? delivery, CancellationToken ct)
    {
        var fees = new Dictionary<int, decimal>();
        foreach (var d in delivery ?? [])
        {
            var grams = lines.Where(l => l.MaCuaHang == d.MaCuaHang).Sum(l => l.Grams);
            if (grams <= 0)
                continue;
            var store = await db.CuaHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaCuaHang == d.MaCuaHang, ct);
            var address = await db.DiaChiNguoiMua.AsNoTracking()
                .SingleOrDefaultAsync(x => x.MaDiaChi == d.MaDiaChi && x.MaNguoiMua == buyerId && x.TrangThai == "ACTIVE", ct);
            if (store == null || address == null)
                continue;
            Require(d.LoaiDichVu != "EXPRESS" || StillGood.Api.V2.Domain.Shipping.ShippingArea.CanExpress(store.DiaChi, address.DiaChi), "Hỏa tốc chỉ hỗ trợ giao trong cùng tỉnh/thành phố với cửa hàng. Vui lòng chọn giao tiêu chuẩn.");
            var distance = StillGood.Api.V2.Domain.ShippingPricing.DistanceKm(store.ViDo, store.KinhDo, address.ViDo, address.KinhDo);
            fees[d.MaCuaHang] = StillGood.Api.V2.Domain.ShippingPricing.Fee(d.LoaiDichVu, distance, grams);
        }
        return fees;
    }

    private static string DisplayStatus(KhuyenMai v, DateTime now)
    {
        if (v.TrangThai != "ACTIVE")
            return "PAUSED";
        if (now < v.HieuLucTu)
            return "UPCOMING";
        if (now > v.HieuLucDen)
            return "ENDED";
        if (v.SoLuong.HasValue && v.SoLuongDaDung + v.SoLuongDangGiu >= v.SoLuong)
            return "EXHAUSTED";
        return "ACTIVE";
    }

    public async Task<object> Mine(RequestActor actor, CancellationToken ct)
    {
        List<KhuyenMai> rows;
        if (actor.Role == "Seller")
        {
            var storeIds = await db.CuaHang.Where(s => s.MaNguoiBan == actor.Id).Select(s => s.MaCuaHang).ToListAsync(ct);
            rows = await db.KhuyenMai.Where(x => x.MaCuaHang != null && storeIds.Contains(x.MaCuaHang.Value))
                .OrderByDescending(x => x.MaKhuyenMai).AsNoTracking().ToListAsync(ct);
        }
        else
        {
            Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);
            rows = await db.KhuyenMai.Where(x => x.PhamVi == "SAN").OrderByDescending(x => x.MaKhuyenMai).AsNoTracking().ToListAsync(ct);
        }
        var ids = rows.Select(x => x.MaKhuyenMai).ToList();
        // What each program has actually cost, from the per-order snapshot (only committed usage counts).
        var cost = await db.SuDungKhuyenMai.AsNoTracking().Where(x => ids.Contains(x.MaKhuyenMai) && x.TrangThai == "USED")
            .GroupBy(x => x.MaKhuyenMai)
            .Select(g => new { MaKhuyenMai = g.Key, NguoiBan = g.Sum(x => x.SoTienGiamNguoiBan), San = g.Sum(x => x.SoTienGiamSan), SoDon = g.Count() })
            .ToDictionaryAsync(x => x.MaKhuyenMai, ct);
        var orderIds = db.SuDungKhuyenMai.Where(x => ids.Contains(x.MaKhuyenMai) && x.TrangThai == "USED")
            .Select(x => x.MaDonHang);
        var usages = await db.SuDungKhuyenMai.AsNoTracking()
            .Where(x => orderIds.Contains(x.MaDonHang) && x.TrangThai == "USED")
            .Select(x => new VoucherCostUsage(x.MaSuDung, x.MaKhuyenMai, x.MaDonHang, x.SoTienGiamSan)).ToListAsync(ct);
        var recoveryLines = await (
            from entry in db.SoCaiSan.AsNoTracking()
            join refund in db.HoanTien on entry.MaHoanTien equals (long?)refund.MaHoanTien
            join line in db.ChiTietDonHang on refund.MaChiTietDonHang equals (int?)line.MaChiTietDonHang
            where entry.LoaiBut == "HOAN_TRO_GIA_SAN" && refund.TrangThai == "SUCCEEDED" && orderIds.Contains(line.MaDonHang)
            select new { line.MaDonHang, entry.SoTien }).ToListAsync(ct);
        var recovered = VoucherCostCalculator.Recovered(usages, recoveryLines.GroupBy(x => x.MaDonHang)
            .ToDictionary(x => x.Key, x => x.Sum(r => r.SoTien)));
        var now = DateTime.UtcNow;
        return rows.Select(v => new
        {
            v.MaKhuyenMai,
            v.Ma,
            v.TenChuongTrinh,
            v.MoTa,
            nhomHanSuDung = VoucherExpiryScope.Read(v.NhomHanSuDung),
            v.PhamVi,
            v.MaCuaHang,
            v.NguonTaiTro,
            v.TyLeNguoiBanChiu,
            v.LoaiUuDai,
            v.LoaiGiam,
            v.GiaTri,
            v.GiamToiDa,
            v.DonToiThieu,
            v.SoLuong,
            v.SoLuongDaDung,
            v.SoLuongDangGiu,
            v.MoiNguoiToiDa,
            v.HieuLucTu,
            v.HieuLucDen,
            v.TrangThai,
            v.CreatedAt,
            trangThaiHienThi = DisplayStatus(v, now),
            soDonDaDung = cost.TryGetValue(v.MaKhuyenMai, out var c) ? c.SoDon : 0,
            chiPhiCuaHang = cost.TryGetValue(v.MaKhuyenMai, out var c1) ? c1.NguoiBan : 0m,
            chiPhiSan = cost.TryGetValue(v.MaKhuyenMai, out var c2) ? Math.Max(0, c2.San - recovered.GetValueOrDefault(v.MaKhuyenMai)) : 0m,
            chiPhiSanBanDau = cost.TryGetValue(v.MaKhuyenMai, out var grossCost) ? grossCost.San : 0m,
            khuyenMaiSanThuHoi = recovered.GetValueOrDefault(v.MaKhuyenMai),
        }).ToList();
    }

    // Server-side rules; the UI mirrors them but is never trusted.
    private static void ValidateRequest(VoucherRequest r)
    {
        var groups = VoucherExpiryScope.Normalize(r.NhomHanSuDung);
        Guard.Require(groups == null || r.LoaiUuDai == "GIAM_GIA", "Điều kiện cận hạn chỉ áp dụng cho mã giảm tiền hàng.");
        Guard.Require(r.HieuLucDen >= r.HieuLucTu, "Thời gian kết thúc không được trước thời gian bắt đầu.");
        if (r.LoaiGiam == "PHAN_TRAM")
        {
            Guard.Require(r.GiaTri > 0 && r.GiaTri <= 100, "Phần trăm giảm phải lớn hơn 0 và không vượt quá 100.");
            Guard.Require(r.GiaTri == decimal.Round(r.GiaTri, 2), "Phần trăm giảm chỉ được có tối đa 2 chữ số thập phân.");
        }
        else
            Guard.Require(r.GiaTri > 0 && r.GiaTri == decimal.Truncate(r.GiaTri), "Số tiền giảm phải là số đồng nguyên và lớn hơn 0.");
        Guard.Require(r.DonToiThieu >= 0 && r.DonToiThieu <= 100000000 && r.DonToiThieu == decimal.Truncate(r.DonToiThieu), "Nhập đơn hàng tối thiểu từ 0 đến 100.000.000 đ, không có phần lẻ.");
        // For a free-shipping code the amount is a part of the shipping fee, not of the goods, so it need not be below the minimum order.
        Guard.Require(r.LoaiUuDai == "FREESHIP" || r.LoaiGiam != "SO_TIEN" || r.DonToiThieu == 0 || r.GiaTri <= r.DonToiThieu, "Số tiền giảm không được lớn hơn đơn hàng tối thiểu.");
        Guard.Require(r.GiamToiDa == null || r.GiamToiDa > 0, "Mức giảm tối đa phải lớn hơn 0.");
        Guard.Require(r.SoLuong == null || r.SoLuong > 0, "Tổng lượt sử dụng phải lớn hơn 0.");
        Guard.Require(r.MoiNguoiToiDa > 0, "Giới hạn mỗi khách phải lớn hơn 0.");
        Guard.Require(r.SoLuong == null || r.MoiNguoiToiDa <= r.SoLuong, "Giới hạn mỗi khách không được lớn hơn tổng lượt sử dụng.");
    }

    public async Task<KhuyenMai> Create(RequestActor actor, VoucherRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Admin" or "Seller", "Không có quyền tạo khuyến mãi.", 403);
        Guard.Require(r.LoaiUuDai != "FREESHIP" || actor.Role == "Admin", "Chỉ quản trị viên mới tạo được mã miễn phí vận chuyển.", 403);
        ValidateRequest(r);
        Guard.Require(r.HieuLucDen > DateTime.UtcNow, "Thời gian kết thúc phải ở tương lai.");
        var ma = r.Ma.Trim().ToUpperInvariant();
        Guard.Require(System.Text.RegularExpressions.Regex.IsMatch(ma, "^[A-Z0-9]{3,30}$"), "Mã chỉ gồm chữ không dấu và số, dài 3–30 ký tự.");
        Guard.Require(!await db.KhuyenMai.AnyAsync(x => x.Ma == ma, ct), "Mã khuyến mãi đã tồn tại.", 409);
        int? maCuaHang = null;
        string phamVi;
        if (actor.Role == "Admin")
            phamVi = "SAN";
        else
        {
            phamVi = "CUA_HANG";
            maCuaHang = await db.CuaHang.Where(s => s.MaNguoiBan == actor.Id).Select(s => (int?)s.MaCuaHang).FirstOrDefaultAsync(ct);
            Guard.Require(maCuaHang != null, "Chưa có cửa hàng.", 409);
        }
        var (nguon, tyLe) = FundingSource.ForScope(phamVi);
        var voucher = new KhuyenMai
        {
            Ma = ma,
            TenChuongTrinh = string.IsNullOrWhiteSpace(r.TenChuongTrinh) ? null : r.TenChuongTrinh.Trim(),
            MoTa = r.MoTa,
            NhomHanSuDung = VoucherExpiryScope.Normalize(r.NhomHanSuDung),
            PhamVi = phamVi,
            MaCuaHang = maCuaHang,
            NguonTaiTro = nguon,
            TyLeNguoiBanChiu = tyLe,
            LoaiUuDai = r.LoaiUuDai,
            LoaiGiam = r.LoaiGiam,
            GiaTri = r.GiaTri,
            // A fixed-amount voucher has no "up to": the cap only means something for a percentage.
            GiamToiDa = r.LoaiGiam == "PHAN_TRAM" ? r.GiamToiDa : null,
            DonToiThieu = r.DonToiThieu,
            SoLuong = r.SoLuong,
            MoiNguoiToiDa = r.MoiNguoiToiDa,
            HieuLucTu = r.HieuLucTu,
            HieuLucDen = r.HieuLucDen,
            TrangThai = r.TrangThai,
            MaNguoiTaoLoai = actor.Role == "Admin" ? "ADMIN" : "SELLER",
            MaNguoiTao = actor.Id,
        };
        db.KhuyenMai.Add(voucher);
        await db.SaveChangesAsync(ct);
        await NotifyPublished(voucher, ct);
        return voucher;
    }

    private async Task<KhuyenMai> LoadOwned(RequestActor actor, int id, CancellationToken ct)
    {
        var voucher = await db.KhuyenMai.SingleOrDefaultAsync(x => x.MaKhuyenMai == id, ct) ?? throw new ApiException(404, "Voucher not found.");
        if (actor.Role == "Seller")
            Guard.Require(await db.CuaHang.AnyAsync(s => s.MaCuaHang == voucher.MaCuaHang && s.MaNguoiBan == actor.Id, ct), "Không có quyền sửa khuyến mãi này.", 403);
        else
            Guard.Require(actor.Role == "Admin", "Không có quyền.", 403);
        return voucher;
    }

    public async Task<KhuyenMai> Update(RequestActor actor, int id, VoucherRequest r, CancellationToken ct)
    {
        var voucher = await LoadOwned(actor, id, ct);
        var wasActive = voucher.TrangThai == "ACTIVE";
        ValidateRequest(r);
        Guard.Require(r.LoaiUuDai == voucher.LoaiUuDai, "Không thể đổi loại ưu đãi của khuyến mãi đã tạo. Hãy tạo khuyến mãi mới.", 409);
        var now = DateTime.UtcNow;
        var inUse = voucher.SoLuongDaDung + voucher.SoLuongDangGiu > 0 || await db.SuDungKhuyenMai.AnyAsync(x => x.MaKhuyenMai == id, ct);
        // Orders carry their own snapshot of what was discounted and who paid, so editing a promotion can
        // never change a past order. What is locked once the program is live is its identity: the offer
        // buyers already saw and the clock they were promised.
        if (inUse)
        {
            Guard.Require(VoucherExpiryScope.Normalize(r.NhomHanSuDung) == voucher.NhomHanSuDung, "Khuyến mãi đã có lượt sử dụng: không thể đổi nhóm hạn dùng.", 409);
            Guard.Require(r.LoaiGiam == voucher.LoaiGiam && r.GiaTri == voucher.GiaTri && (r.GiamToiDa ?? 0) == (voucher.GiamToiDa ?? 0),
                "Khuyến mãi đã có người dùng: không thể đổi loại giảm, mức giảm hoặc mức giảm tối đa. Hãy tạo khuyến mãi mới.", 409);
            Guard.Require(r.SoLuong == null || r.SoLuong >= voucher.SoLuongDaDung + voucher.SoLuongDangGiu,
                "Tổng lượt sử dụng không được thấp hơn số lượt đã dùng và đang giữ.", 409);
        }
        if (voucher.HieuLucTu <= now)
            Guard.Require(r.HieuLucTu == voucher.HieuLucTu, "Khuyến mãi đã bắt đầu: không thể đổi thời gian bắt đầu.", 409);
        voucher.TenChuongTrinh = string.IsNullOrWhiteSpace(r.TenChuongTrinh) ? null : r.TenChuongTrinh.Trim();
        voucher.MoTa = r.MoTa;
        voucher.NhomHanSuDung = VoucherExpiryScope.Normalize(r.NhomHanSuDung);
        voucher.LoaiGiam = r.LoaiGiam;
        voucher.GiaTri = r.GiaTri;
        voucher.GiamToiDa = r.LoaiGiam == "PHAN_TRAM" ? r.GiamToiDa : null;
        voucher.DonToiThieu = r.DonToiThieu;
        voucher.SoLuong = r.SoLuong;
        voucher.MoiNguoiToiDa = r.MoiNguoiToiDa;
        voucher.HieuLucTu = r.HieuLucTu;
        voucher.HieuLucDen = r.HieuLucDen;
        voucher.TrangThai = r.TrangThai;
        await db.SaveChangesAsync(ct);
        if (!wasActive) await NotifyPublished(voucher, ct);
        return voucher;
    }

    public async Task<KhuyenMai> SetStatus(RequestActor actor, int id, string trangThai, CancellationToken ct)
    {
        var voucher = await LoadOwned(actor, id, ct);
        var wasActive = voucher.TrangThai == "ACTIVE";
        voucher.TrangThai = trangThai;
        await db.SaveChangesAsync(ct);
        if (!wasActive) await NotifyPublished(voucher, ct);
        return voucher;
    }

    private async Task NotifyPublished(KhuyenMai voucher, CancellationToken ct)
    {
        if (voucher.TrangThai != "ACTIVE" || voucher.HieuLucDen <= DateTime.UtcNow) return;
        // Publish when a code is announced, including scheduled offers. Never notify for drafts.
        // Page recipients rather than loading the entire buyer table into memory.
        var marker = "\"maKhuyenMai\":" + voucher.MaKhuyenMai + ",";
        var lastId = 0;
        while (true)
        {
            var recipients = await db.NguoiMua.AsNoTracking()
                .Where(b => b.TrangThai == "ACTIVE" && b.MaNguoiMua > lastId)
                .OrderBy(b => b.MaNguoiMua).Select(b => b.MaNguoiMua).Take(500).ToListAsync(ct);
            if (recipients.Count == 0) break;
            var sent = await db.ThongBao.AsNoTracking().Where(n => n.VaiTroNhan == NotificationRouting.Buyer
                && n.Loai == NotificationEvents.KhuyenMaiMoi && recipients.Contains(n.MaNguoiNhan)
                && n.DuLieu != null && n.DuLieu.Contains(marker)).Select(n => n.MaNguoiNhan).ToListAsync(ct);
            foreach (var buyer in recipients.Except(sent))
                notifications.SendNotification(NotificationRouting.Buyer, buyer, NotificationEvents.KhuyenMaiMoi, new {
                    maKhuyenMai = voucher.MaKhuyenMai, ma = voucher.Ma, maCuaHang = voucher.MaCuaHang,
                    tenChuongTrinh = voucher.TenChuongTrinh, hieuLucTu = voucher.HieuLucTu, hieuLucDen = voucher.HieuLucDen,
                });
            lastId = recipients[^1];
        }
    }

    public async Task<object> Available(RequestActor actor, List<int> maLoList, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được xem khuyến mãi.", 403);
        var now = DateTime.UtcNow;
        var lines = await ResolveCartLines(actor.Id, maLoList, ct);
        var storeIds = lines.Select(x => x.MaCuaHang).Distinct().ToList();
        var candidates = await db.KhuyenMai.AsNoTracking()
            .Where(x => x.TrangThai == "ACTIVE" && x.HieuLucTu <= now && x.HieuLucDen >= now
                && (x.SoLuong == null || x.SoLuongDaDung + x.SoLuongDangGiu < x.SoLuong)
                && (x.PhamVi == "SAN" || (x.MaCuaHang != null && storeIds.Contains(x.MaCuaHang.Value))))
            .ToListAsync(ct);
        var candidateIds = candidates.Select(x => x.MaKhuyenMai).ToArray();
        var usageCounts = await db.SuDungKhuyenMai
            .Where(x => candidateIds.Contains(x.MaKhuyenMai) && x.MaNguoiMua == actor.Id && x.TrangThai != "RELEASED")
            .Select(x => new { x.MaKhuyenMai, x.MaNhomDonHang }).Distinct()
            .GroupBy(x => x.MaKhuyenMai)
            .Select(g => new { Id = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Id, x => x.Count, ct);
        var result = new List<object>();
        foreach (var v in candidates)
        {
            var used = usageCounts.GetValueOrDefault(v.MaKhuyenMai);
            if (used >= v.MoiNguoiToiDa)
                continue;
            var scoped = await EligibleLines(v, lines, ct);
            var subtotal = scoped.Sum(x => x.ThanhTien);
            result.Add(new
            {
                v.MaKhuyenMai,
                v.Ma,
                v.TenChuongTrinh,
                v.MoTa,
                nhomHanSuDung = VoucherExpiryScope.Read(v.NhomHanSuDung),
                v.PhamVi,
                v.MaCuaHang,
                v.LoaiUuDai,
                v.NguonTaiTro,
                v.LoaiGiam,
                v.GiaTri,
                v.GiamToiDa,
                v.DonToiThieu,
                v.HieuLucTu,
                v.HieuLucDen,
                duDieuKien = subtotal >= v.DonToiThieu,
            });
        }
        return result;
    }

    public async Task<VoucherPreviewResponse> Preview(RequestActor actor, VoucherPreviewRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được dùng mã khuyến mãi.", 403);
        var lines = await ResolveCartLines(actor.Id, r.MaLoList, ct);
        if (r.MaCuaHang.HasValue)
            lines = lines.Where(x => x.MaCuaHang == r.MaCuaHang.Value).ToList();
        var (voucher, error, discount, _, _) = await Evaluate(actor.Id, r.Ma, lines, ct);
        if (error == null && r.MaCuaHang.HasValue && !(voucher!.PhamVi == "CUA_HANG" && voucher.MaCuaHang == r.MaCuaHang))
            return new VoucherPreviewResponse(false, "Mã này không phải mã của cửa hàng đã chọn.", 0);
        if (error != null)
            return new VoucherPreviewResponse(false, error, 0);
        var (seller, platform) = FundingSource.Split(discount, voucher!.TyLeNguoiBanChiu);
        return new VoucherPreviewResponse(true, null, discount, seller, platform, voucher.NguonTaiTro);
    }

    public async Task<VoucherStackPreviewResponse> PreviewStack(RequestActor actor, VoucherStackPreviewRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Buyer", "Chỉ người mua được dùng mã khuyến mãi.", 403);
        var lines = await ResolveCartLines(actor.Id, r.MaLoList, ct);
        // What is still payable on each line once the discounts applied so far are taken off.
        var remaining = lines.Select(x => x.ThanhTien).ToArray();
        void Take(IEnumerable<int> idx, decimal discount)
        {
            var ix = idx.ToList();
            var parts = PromotionAllocator.Allocate(discount, ix.Select(i => remaining[i]).ToList());
            for (var k = 0; k < ix.Count; k++)
                remaining[ix[k]] -= parts[k];
        }
        VoucherPart Part(KhuyenMai v, decimal discount)
        {
            var (seller, platform) = FundingSource.Split(discount, v.TyLeNguoiBanChiu);
            return new VoucherPart(v.Ma, true, null, discount, seller, platform, v.NguonTaiTro);
        }
        var stores = new List<StoreVoucherPart>();
        foreach (var s in r.Stores ?? [])
        {
            if (string.IsNullOrWhiteSpace(s.Ma))
            {
                stores.Add(new StoreVoucherPart(s.MaCuaHang, null));
                continue;
            }
            var idx = Enumerable.Range(0, lines.Count).Where(i => lines[i].MaCuaHang == s.MaCuaHang).ToList();
            var view = idx.Select(i => lines[i] with { ThanhTien = remaining[i] }).ToList();
            var (voucher, error, _, perStore, eligible) = await Evaluate(actor.Id, s.Ma, view, ct);
            if (error == null && !(voucher!.PhamVi == "CUA_HANG" && voucher.MaCuaHang == s.MaCuaHang))
                error = "Mã này không phải mã của cửa hàng đã chọn.";
            if (error != null)
            {
                stores.Add(new StoreVoucherPart(s.MaCuaHang, new VoucherPart(s.Ma.Trim().ToUpperInvariant(), false, error, 0, 0, 0, voucher?.NguonTaiTro)));
                continue;
            }
            var discount = perStore.GetValueOrDefault(s.MaCuaHang);
            Take(idx.Where(i => eligible == null || eligible.Contains(lines[i].MaLo)), discount);
            stores.Add(new StoreVoucherPart(s.MaCuaHang, Part(voucher!, discount)));
        }
        VoucherPart? san = null;
        if (!string.IsNullOrWhiteSpace(r.MaKhuyenMaiSan))
        {
            var view = lines.Select((x, i) => x with { ThanhTien = remaining[i] }).ToList();
            var (voucher, error, discount, perStore, eligible) = await Evaluate(actor.Id, r.MaKhuyenMaiSan, view, ct);
            if (error == null && voucher!.PhamVi != "SAN")
                error = "Đây không phải mã khuyến mãi của sàn.";
            if (error != null)
                san = new VoucherPart(r.MaKhuyenMaiSan.Trim().ToUpperInvariant(), false, error, 0, 0, 0, voucher?.NguonTaiTro);
            else
            {
                foreach (var (store, amount) in perStore)
                    Take(Enumerable.Range(0, lines.Count).Where(i => lines[i].MaCuaHang == store && (eligible == null || eligible.Contains(lines[i].MaLo))), amount);
                san = Part(voucher!, discount);
            }
        }
        var valid = stores.Select(x => x.Voucher).Append(san).Where(x => x is { HopLe: true }).Select(x => x!).ToList();
        // The shipping side is judged on what is still payable for goods and on the fee the server quotes itself.
        var fees = await QuoteFees(actor.Id, lines, r.Delivery, ct);
        VoucherPart? shipping = null;
        var shippingByStore = new Dictionary<int, decimal>();
        if (!string.IsNullOrWhiteSpace(r.MaKhuyenMaiVanChuyen))
        {
            var view = lines.Select((x, i) => x with { ThanhTien = remaining[i] }).ToList();
            var (voucher, error, discount, perStore) = await EvaluateShipping(actor.Id, r.MaKhuyenMaiVanChuyen, view, fees, ct);
            if (error != null)
                shipping = new VoucherPart(r.MaKhuyenMaiVanChuyen.Trim().ToUpperInvariant(), false, error, 0, 0, 0, voucher?.NguonTaiTro);
            else
            {
                shippingByStore = perStore;
                shipping = new VoucherPart(voucher!.Ma, true, null, discount, 0, discount, voucher.NguonTaiTro);
            }
        }
        return new VoucherStackPreviewResponse(stores, san, valid.Sum(x => x.SoTienGiam), valid.Sum(x => x.SoTienGiamNguoiBan), valid.Sum(x => x.SoTienGiamSan),
            shipping, fees, shippingByStore);
    }

    public async Task<VoucherReservation?> Reserve(
        int buyerId, string? maKhuyenMai, List<(int MaLo, int MaCuaHang, decimal ThanhTien)> lines, CancellationToken ct, int? onlyStore = null, bool platformOnly = false)
    {
        if (string.IsNullOrWhiteSpace(maKhuyenMai))
            return null;
        var lineInfos = lines.Where(x => !onlyStore.HasValue || x.MaCuaHang == onlyStore.Value)
            .Select(x => new LineInfo(x.MaLo, x.MaCuaHang, x.ThanhTien)).ToList();
        var (voucher, error, _, perStore, eligible) = await Evaluate(buyerId, maKhuyenMai, lineInfos, ct, forUpdate: true);
        Guard.Require(voucher != null && error == null, error ?? "Mã khuyến mãi không hợp lệ.", 409);
        if (onlyStore.HasValue)
            Guard.Require(voucher!.PhamVi == "CUA_HANG" && voucher.MaCuaHang == onlyStore, "Mã này không phải mã của cửa hàng đã chọn.", 409);
        if (platformOnly)
            Guard.Require(voucher!.PhamVi == "SAN", "Đây không phải mã khuyến mãi của sàn.", 409);
        var id = await TakeSlot(voucher!, ct);
        return new VoucherReservation(id, voucher!.Ma, voucher.NguonTaiTro, voucher.TyLeNguoiBanChiu, perStore, eligible);
    }

    public async Task<VoucherReservation?> ReserveShipping(
        int buyerId, string? maKhuyenMai, List<(int MaLo, int MaCuaHang, decimal ThanhTien)> lines, IReadOnlyDictionary<int, decimal> fees, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(maKhuyenMai))
            return null;
        var lineInfos = lines.Select(x => new LineInfo(x.MaLo, x.MaCuaHang, x.ThanhTien)).ToList();
        var (voucher, error, _, perStore) = await EvaluateShipping(buyerId, maKhuyenMai, lineInfos, fees, ct, forUpdate: true);
        Guard.Require(voucher != null && error == null, error ?? "Mã miễn phí vận chuyển không hợp lệ.", 409);
        var id = await TakeSlot(voucher!, ct);
        return new VoucherReservation(id, voucher!.Ma, voucher.NguonTaiTro, voucher.TyLeNguoiBanChiu, perStore);
    }

    // One conditional UPDATE is the whole capacity check: it only succeeds while a slot is free, and
    // SQL Server serialises concurrent updates of the row, so the last slot can only be won once.
    private async Task<int> TakeSlot(KhuyenMai voucher, CancellationToken ct)
    {
        var id = voucher.MaKhuyenMai;
        var taken = await db.Database.ExecuteSqlInterpolatedAsync(
            $"UPDATE dbo.KhuyenMai SET SoLuongDangGiu = SoLuongDangGiu + 1 WHERE MaKhuyenMai = {id} AND TrangThai = 'ACTIVE' AND (SoLuong IS NULL OR SoLuongDaDung + SoLuongDangGiu < SoLuong)", ct);
        Guard.Require(taken == 1, "Mã khuyến mãi đã hết lượt sử dụng.", 409);
        return id;
    }

    public void RecordUsage(int maKhuyenMai, int buyerId, int maDonHang, Guid maNhomDonHang, decimal soTienGiamNguoiBan, decimal soTienGiamSan, decimal soTienGiamPhiVanChuyen = 0)
    {
        db.SuDungKhuyenMai.Add(new SuDungKhuyenMai
        {
            MaKhuyenMai = maKhuyenMai,
            MaNguoiMua = buyerId,
            MaDonHang = maDonHang,
            MaNhomDonHang = maNhomDonHang,
            SoTienGiam = soTienGiamNguoiBan + soTienGiamSan,
            SoTienGiamNguoiBan = soTienGiamNguoiBan,
            SoTienGiamSan = soTienGiamSan,
            SoTienGiamPhiVanChuyen = soTienGiamPhiVanChuyen,
            TrangThai = "RESERVED",
        });
    }

    public async Task CommitGroup(Guid maNhomDonHang, CancellationToken ct)
    {
        var pending = await db.SuDungKhuyenMai.Where(x => x.MaNhomDonHang == maNhomDonHang && x.TrangThai == "RESERVED")
            .Select(x => x.MaKhuyenMai).Distinct().ToListAsync(ct);
        if (pending.Count == 0)
            return;
        var now = DateTime.UtcNow;
        await db.SuDungKhuyenMai.Where(x => x.MaNhomDonHang == maNhomDonHang && x.TrangThai == "RESERVED")
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.TrangThai, "USED").SetProperty(x => x.CapNhatLuc, now), ct);
        foreach (var id in pending)
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE dbo.KhuyenMai SET SoLuongDangGiu = CASE WHEN SoLuongDangGiu > 0 THEN SoLuongDangGiu - 1 ELSE 0 END, SoLuongDaDung = SoLuongDaDung + 1 WHERE MaKhuyenMai = {id}", ct);
    }

    public async Task ReleaseOrder(int maDonHang, CancellationToken ct)
    {
        var active = await db.SuDungKhuyenMai.AsNoTracking().Where(x => x.MaDonHang == maDonHang && x.TrangThai != "RELEASED")
            .Select(x => new { x.MaSuDung, x.MaKhuyenMai, x.MaNhomDonHang, x.TrangThai }).ToListAsync(ct);
        var now = DateTime.UtcNow;
        foreach (var row in active)
        {
            await db.SuDungKhuyenMai.Where(x => x.MaSuDung == row.MaSuDung)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.TrangThai, "RELEASED").SetProperty(x => x.CapNhatLuc, now), ct);
            // The slot belongs to the whole checkout, not to one order: give it back only once the last
            // active order of that checkout for this voucher is gone.
            var stillActive = await db.SuDungKhuyenMai.AnyAsync(x => x.MaKhuyenMai == row.MaKhuyenMai && x.MaNhomDonHang == row.MaNhomDonHang && x.TrangThai != "RELEASED", ct);
            if (stillActive)
                continue;
            if (row.TrangThai == "RESERVED")
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE dbo.KhuyenMai SET SoLuongDangGiu = CASE WHEN SoLuongDangGiu > 0 THEN SoLuongDangGiu - 1 ELSE 0 END WHERE MaKhuyenMai = {row.MaKhuyenMai}", ct);
            else
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE dbo.KhuyenMai SET SoLuongDaDung = CASE WHEN SoLuongDaDung > 0 THEN SoLuongDaDung - 1 ELSE 0 END WHERE MaKhuyenMai = {row.MaKhuyenMai}", ct);
        }
    }
}
