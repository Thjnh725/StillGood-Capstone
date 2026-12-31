using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using StillGood.Api.V2.Domain.Promotions;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class OrderService(V2DbContext db, IConfiguration configuration, IAvailabilityService availability, IShippingService shipping, INotificationService notifications, IPickupSlotService pickupSlots, IWalletService wallet, IBuyerWalletService buyerWallet, IVoucherService vouchers, ILogger<OrderService> logger) : IOrderService
{
    private sealed record AppliedVoucher(int Store, int MaKhuyenMai, decimal Seller, decimal Platform);
    private sealed record StoreChoice(string Loai, DiaChiNguoiMua? Address, string? Method,
        (KhungGioNhanHang Slot, DateOnly Day, DateTime Start)? Pickup, string? Voucher);

    // How long an unpaid MoMo checkout may hold stock and voucher slots before it is cancelled.
    private int MomoPendingMinutes => Math.Max(5, configuration.GetValue<int?>("Payments:MomoPendingMinutes") ?? 120);

    private bool IsMoMoEnabled()
    {
        var envVal = Environment.GetEnvironmentVariable("MoMoV2__Enabled")
                     ?? Environment.GetEnvironmentVariable("MOMO_ENABLED");
        if (!string.IsNullOrWhiteSpace(envVal))
        {
            return bool.TryParse(envVal, out var b) && b;
        }
        return configuration.GetValue<bool>("MoMoV2:Enabled");
    }

    private sealed record NormalizedCheckoutItem(int MaLo, int SoLuong);

    private sealed record NormalizedStoreChoice(
        int MaCuaHang,
        string LoaiNhanHang,
        int? MaDiaChi,
        string? LoaiDichVu,
        string? MaKhuyenMai,
        int? MaKhungGio,
        string? NgayNhan);

    private sealed record NormalizedCheckoutPayload(
        int BuyerId,
        string PaymentMethod,
        string? PlatformVoucher,
        string? ShippingVoucher,
        string? Note,
        List<NormalizedCheckoutItem> Items,
        List<NormalizedStoreChoice> Stores);

    private static string ComputeRequestFingerprint(int buyerId, CheckoutRequest r, IEnumerable<(int MaLo, int SoLuong)> items)
    {
        var normalizedItems = items
            .OrderBy(x => x.MaLo)
            .Select(x => new NormalizedCheckoutItem(x.MaLo, x.SoLuong))
            .ToList();

        List<NormalizedStoreChoice> normalizedStores;
        if (r.Stores is { Count: > 0 })
        {
            normalizedStores = r.Stores
                .OrderBy(s => s.MaCuaHang)
                .Select(s => new NormalizedStoreChoice(
                    s.MaCuaHang,
                    (s.LoaiNhanHang ?? "").Trim().ToUpperInvariant(),
                    s.MaDiaChi,
                    (s.LoaiDichVu ?? "").Trim().ToUpperInvariant() is { Length: > 0 } svc ? svc : null,
                    string.IsNullOrWhiteSpace(s.MaKhuyenMai) ? null : s.MaKhuyenMai.Trim().ToUpperInvariant(),
                    s.PickupSlot?.MaKhungGio,
                    s.PickupSlot?.NgayNhan.ToString("yyyy-MM-dd")
                ))
                .ToList();
        }
        else
        {
            normalizedStores = new List<NormalizedStoreChoice>
            {
                new(
                    0,
                    (r.LoaiNhanHang ?? "").Trim().ToUpperInvariant(),
                    r.MaDiaChi,
                    (r.LoaiDichVu ?? "").Trim().ToUpperInvariant() is { Length: > 0 } svc ? svc : null,
                    string.IsNullOrWhiteSpace(r.MaKhuyenMai) ? null : r.MaKhuyenMai.Trim().ToUpperInvariant(),
                    null,
                    null
                )
            };
        }

        var payload = new NormalizedCheckoutPayload(
            buyerId,
            (r.PhuongThucThanhToan ?? "").Trim().ToUpperInvariant(),
            string.IsNullOrWhiteSpace(r.MaKhuyenMaiSan) ? null : r.MaKhuyenMaiSan.Trim().ToUpperInvariant(),
            string.IsNullOrWhiteSpace(r.MaKhuyenMaiVanChuyen) ? null : r.MaKhuyenMaiVanChuyen.Trim().ToUpperInvariant(),
            string.IsNullOrWhiteSpace(r.GhiChu) ? null : r.GhiChu.Trim(),
            normalizedItems,
            normalizedStores
        );

        var canonicalJson = JsonSerializer.Serialize(payload, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            WriteIndented = false
        });

        using var sha = SHA256.Create();
        return Convert.ToHexString(sha.ComputeHash(Encoding.UTF8.GetBytes(canonicalJson)));
    }

    private async Task<string> ReconstructLegacyOrderFingerprint(Guid groupId, bool hasStores, CancellationToken ct)
    {
        var group = await db.NhomDonHang.AsNoTracking().SingleAsync(x => x.MaNhomDonHang == groupId, ct);
        var payment = await db.GiaoDichThanhToan.AsNoTracking().FirstOrDefaultAsync(x => x.MaNhomDonHang == groupId, ct);
        var orders = await db.DonHang.AsNoTracking().Where(x => x.MaNhomDonHang == groupId).OrderBy(x => x.MaCuaHang).ToListAsync(ct);
        var orderIds = orders.Select(x => x.MaDonHang).ToList();

        var items = await (from d in db.ChiTietDonHang.AsNoTracking()
                           where orderIds.Contains(d.MaDonHang)
                           select new { d.MaLo, d.SoLuong }).ToListAsync(ct);

        var pickupSlots = await db.DonTuDenCuaHang.AsNoTracking().Where(p => orderIds.Contains(p.MaDonHang)).ToListAsync(ct);
        var deliveryOrders = await db.DonGiaoTanNoi.AsNoTracking().Where(d => orderIds.Contains(d.MaDonHang)).ToListAsync(ct);
        var usedVouchers = await (from u in db.SuDungKhuyenMai.AsNoTracking()
                                  join k in db.KhuyenMai.AsNoTracking() on u.MaKhuyenMai equals k.MaKhuyenMai
                                  where u.MaNhomDonHang == groupId
                                  select new { u.MaDonHang, k.Ma, k.PhamVi, k.LoaiUuDai }).ToListAsync(ct);

        var platformVoucher = usedVouchers.FirstOrDefault(v => v.PhamVi == "SAN" && v.LoaiUuDai != "FREESHIP")?.Ma;
        var shippingVoucher = usedVouchers.FirstOrDefault(v => v.LoaiUuDai == "FREESHIP")?.Ma;

        const string demoPrefix = "[DEMO ORDER - ĐỒ ÁN TỐT NGHIỆP - KHÔNG GIAO THỰC TẾ]";
        string? originalNote = orders.FirstOrDefault()?.GhiChu;
        if (originalNote != null && originalNote.StartsWith(demoPrefix, StringComparison.OrdinalIgnoreCase))
        {
            originalNote = originalNote.Substring(demoPrefix.Length).TrimStart();
            if (originalNote.StartsWith("|"))
            {
                originalNote = originalNote.Substring(1).TrimStart();
            }
            if (string.IsNullOrWhiteSpace(originalNote))
            {
                originalNote = null;
            }
        }

        var stores = hasStores
            ? orders.Select(o =>
            {
                var pickup = pickupSlots.FirstOrDefault(p => p.MaDonHang == o.MaDonHang);
                var delivery = deliveryOrders.FirstOrDefault(d => d.MaDonHang == o.MaDonHang);
                var storeVoucher = usedVouchers.FirstOrDefault(v => v.MaDonHang == o.MaDonHang && v.PhamVi == "CUA_HANG")?.Ma;
                var pickupSlot = pickup != null && pickup.MaKhungGio.HasValue
                    ? new CheckoutPickupSlot(o.MaCuaHang, pickup.MaKhungGio.Value, DateOnly.FromDateTime(pickup.ThoiGianNhanDuKien))
                    : null;
                return new CheckoutStoreChoice(
                    o.MaCuaHang,
                    o.LoaiNhanHang,
                    o.MaDiaChiNguon,
                    delivery?.LoaiDichVu,
                    pickupSlot,
                    storeVoucher
                );
            }).ToList()
            : null;

        var firstDelivery = deliveryOrders.FirstOrDefault();
        var fakeReq = new CheckoutRequest(
            LoaiNhanHang: orders.FirstOrDefault()?.LoaiNhanHang,
            MaDiaChi: orders.FirstOrDefault()?.MaDiaChiNguon,
            Stores: stores,
            GhiChu: originalNote,
            LoaiDichVu: firstDelivery?.LoaiDichVu,
            PhuongThucThanhToan: payment?.PhuongThuc ?? "CASH",
            MaKhuyenMaiSan: platformVoucher,
            MaKhuyenMaiVanChuyen: shippingVoucher
        );

        return ComputeRequestFingerprint(group.MaNguoiMua, fakeReq, items.Select(x => (x.MaLo, x.SoLuong)));
    }

    private static string? ExtractFingerprint(string? rawResponse)
    {
        if (string.IsNullOrWhiteSpace(rawResponse)) return null;
        try
        {
            using var doc = JsonDocument.Parse(rawResponse);
            if (doc.RootElement.TryGetProperty("idempotencyFingerprint", out var prop))
                return prop.GetString();
        }
        catch
        {
            // ignored if not valid JSON
        }
        return null;
    }

    private IQueryable<DonHang> Accessible(RequestActor actor) => actor.Role switch { "Buyer" => db.DonHang.Where(x => x.MaNguoiMua == actor.Id), "Seller" => db.DonHang.Where(x => db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == actor.Id)), _ => db.DonHang };

    public Task<object> Checkout(int buyerId, CheckoutRequest r, CancellationToken ct) =>
        DeadlockRetry.Run(() => CheckoutCore(buyerId, r, ct), () => db.ChangeTracker.Clear(), ct);

    public async Task<object> GetCheckoutStatusByRequestId(int buyerId, string key, CancellationToken ct)
    {
        Require(!string.IsNullOrWhiteSpace(key) && key.Length >= 8 && key.Length <= 64, "Mã yêu cầu không hợp lệ.", 400);

        var earlier = await (from p in db.GiaoDichThanhToan.AsNoTracking()
                             join g in db.NhomDonHang.AsNoTracking() on p.MaNhomDonHang equals g.MaNhomDonHang
                             where p.MaYeuCau == key
                             select new { g.MaNhomDonHang, g.MaNguoiMua, g.TongThanhToan, p.PhuongThuc, p.TrangThai, p.ThoiGianTao }).SingleOrDefaultAsync(ct);

        if (earlier == null)
        {
            return new { found = false, maYeuCau = key };
        }

        Require(earlier.MaNguoiMua == buyerId, "Không có quyền truy cập yêu cầu thanh toán này.", 403);

        var orders = await db.DonHang.AsNoTracking()
            .Where(x => x.MaNhomDonHang == earlier.MaNhomDonHang)
            .OrderBy(x => x.MaDonHang)
            .ToListAsync(ct);

        return new
        {
            found = true,
            maYeuCau = key,
            maNhomDonHang = earlier.MaNhomDonHang,
            tongThanhToan = earlier.TongThanhToan,
            phuongThuc = earlier.PhuongThuc,
            trangThai = earlier.TrangThai,
            thoiGianTao = earlier.ThoiGianTao,
            orders
        };
    }

    private async Task<object> CheckoutCore(int buyerId, CheckoutRequest r, CancellationToken ct)
    {
        var legacy = r.Stores is not { Count: > 0 };
        if (legacy)
        {
            Require(r.LoaiNhanHang is "DELIVERY" or "STORE_PICKUP", "Use DELIVERY or STORE_PICKUP.");
            // Old clients supplying a carrier retain standard delivery semantics.
            var legacyMethod = r.LoaiDichVu ?? (r.MaDVVC.HasValue ? "STANDARD" : null);
            if (r.LoaiNhanHang == "DELIVERY")
                Require(legacyMethod is "STANDARD" or "EXPRESS", "Chọn phương thức giao hàng hợp lệ.");
        }
        Require(r.PhuongThucThanhToan is "CASH" or "MOMO" or "WALLET" or "PAYOS", "Use CASH, MOMO, PAYOS or WALLET.");
        if (r.PhuongThucThanhToan == "MOMO")
            Require(IsMoMoEnabled(), "MoMo V2 is not configured/enabled.", 503);
        if (r.PhuongThucThanhToan == "PAYOS")
            new StillGood.Api.V2.Integrations.PayOS.PayosSettings(configuration).RequireConfigured();
        // No client-supplied unit price or total. Serializable transaction
        // protects cart snapshots and reserves inventory across all stores.
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var now = DateTime.UtcNow;
        // Deduplicate requests with the same idempotency key (double click, retry after network timeout)
        if (!string.IsNullOrWhiteSpace(r.MaYeuCauThanhToan))
        {
            var earlier = await (from p in db.GiaoDichThanhToan.AsNoTracking()
                                 join g in db.NhomDonHang.AsNoTracking() on p.MaNhomDonHang equals g.MaNhomDonHang
                                 where p.MaYeuCau == r.MaYeuCauThanhToan
                                 select new { g.MaNhomDonHang, g.MaNguoiMua, g.TongThanhToan, p.PhuongThuc, p.RawResponse }).SingleOrDefaultAsync(ct);
            if (earlier != null)
            {
                Require(earlier.MaNguoiMua == buyerId, "Mã yêu cầu thanh toán đã được dùng bởi tài khoản khác.", 409);
                if (!string.Equals(earlier.PhuongThuc, r.PhuongThucThanhToan == "PAYOS" ? "BANK_TRANSFER" : r.PhuongThucThanhToan, StringComparison.OrdinalIgnoreCase))
                {
                    throw new ApiException(409, "Mã yêu cầu thanh toán (Idempotency Key) đã được sử dụng cho phương thức thanh toán khác.");
                }

                List<(int MaLo, int SoLuong)> requestItems;
                if (r.Items is { Count: > 0 })
                {
                    requestItems = r.Items.Select(x => (x.MaLo, x.SoLuong)).ToList();
                }
                else
                {
                    var cartSnapshot = await db.GioHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaNguoiMua == buyerId, ct);
                    var cartItems = cartSnapshot != null
                        ? await db.ChiTietGioHang.AsNoTracking().Where(x => x.MaGioHang == cartSnapshot.MaGioHang).ToListAsync(ct)
                        : new List<ChiTietGioHang>();

                    if (r.MaLoList is { Count: > 0 })
                        cartItems = cartItems.Where(x => r.MaLoList.Contains(x.MaLo)).ToList();

                    if (cartItems.Count > 0)
                    {
                        requestItems = cartItems.Select(x => (x.MaLo, x.SoLuong)).ToList();
                    }
                    else
                    {
                        var earlierDetails = await (from d in db.ChiTietDonHang.AsNoTracking()
                                                    join o in db.DonHang.AsNoTracking() on d.MaDonHang equals o.MaDonHang
                                                    where o.MaNhomDonHang == earlier.MaNhomDonHang
                                                    select new { d.MaLo, d.SoLuong }).ToListAsync(ct);
                        requestItems = earlierDetails.Select(x => (x.MaLo, x.SoLuong)).ToList();
                    }
                }

                var currentFingerprint = ComputeRequestFingerprint(buyerId, r, requestItems);
                var storedFingerprint = ExtractFingerprint(earlier.RawResponse);
                if (storedFingerprint != null)
                {
                    if (!string.Equals(storedFingerprint, currentFingerprint, StringComparison.OrdinalIgnoreCase))
                    {
                        throw new ApiException(409, "Mã yêu cầu thanh toán (Idempotency Key) trùng lặp với nội dung đơn hàng khác. Vui lòng tạo yêu cầu mới.");
                    }
                }
                else
                {
                    var legacyFingerprint = await ReconstructLegacyOrderFingerprint(earlier.MaNhomDonHang, r.Stores is { Count: > 0 }, ct);
                    if (!string.Equals(legacyFingerprint, currentFingerprint, StringComparison.OrdinalIgnoreCase))
                    {
                        throw new ApiException(409, "Mã yêu cầu thanh toán (Idempotency Key) trùng lặp với nội dung đơn hàng khác. Vui lòng tạo yêu cầu mới.");
                    }
                }

                return new
                {
                    earlier.MaNhomDonHang,
                    earlier.TongThanhToan,
                    orders = await db.DonHang.AsNoTracking().Where(x => x.MaNhomDonHang == earlier.MaNhomDonHang).OrderBy(x => x.MaDonHang).ToListAsync(ct),
                    soDuVi = earlier.PhuongThuc == "WALLET" ? await buyerWallet.Balance(buyerId, ct) : (decimal?)null,
                    daXuLyTruoc = true
                };
            }
        }
        var buyer = await db.NguoiMua.SingleAsync(x => x.MaNguoiMua == buyerId, ct);
        var cart = await db.GioHang.SingleOrDefaultAsync(x => x.MaNguoiMua == buyerId, ct) ?? throw new ApiException(409, "Cart is empty.");
        var items = await db.ChiTietGioHang.Where(x => x.MaGioHang == cart.MaGioHang).OrderBy(x => x.MaLo).ToListAsync(ct);
        if (r.MaLoList is { Count: > 0 })
        {
            var selected = r.MaLoList.ToHashSet();
            items = items.Where(x => selected.Contains(x.MaLo)).ToList();
        }
        Require(items.Count is > 0 and <= 100, "Chọn 1–100 sản phẩm trong giỏ hàng để đặt hàng.");
        if (r.Items is { Count: > 0 })
        {
            foreach (var reqItem in r.Items)
            {
                var match = items.SingleOrDefault(x => x.MaLo == reqItem.MaLo);
                if (match == null || match.SoLuong != reqItem.SoLuong)
                {
                    throw new ApiException(409, $"Số lượng sản phẩm trong giỏ hàng (mã lô {reqItem.MaLo}) đã thay đổi. Vui lòng làm mới giỏ hàng.");
                }
            }
        }
        var lotsById = await InventoryBatch.LoadTrackedLots(db, items.Select(x => x.MaLo), ct);
        var productIds = lotsById.Values.Select(x => x.MaSanPham).Distinct().ToArray();
        var productsById = await db.SanPham.Where(x => productIds.Contains(x.MaSanPham))
            .OrderBy(x => x.MaSanPham).ToDictionaryAsync(x => x.MaSanPham, ct);
        if (productsById.Count != productIds.Length) throw new InvalidOperationException("A referenced product was not found.");
        var loaded = items.Select(item => (Item: item, Lot: lotsById[item.MaLo], Product: productsById[lotsById[item.MaLo].MaSanPham])).ToList();
        var cartStoreIds = loaded.Select(x => x.Product.MaCuaHang).Distinct().ToList();
        // One fulfilment choice per store in the cart. The legacy request shape is
        // expanded into the same per-store form so there is a single code path.
        var requested = legacy
            ? cartStoreIds.Select(id => new CheckoutStoreChoice(id, r.LoaiNhanHang!, r.MaDiaChi, r.LoaiDichVu ?? (r.MaDVVC.HasValue ? "STANDARD" : null),
                r.PickupSlots?.FirstOrDefault(x => x.MaCuaHang == id))).ToList()
            : r.Stores!;
        Require(requested.Select(x => x.MaCuaHang).Distinct().Count() == requested.Count, "Mỗi cửa hàng chỉ chọn một cách nhận hàng.");
        Require(requested.Count == cartStoreIds.Count && requested.All(x => cartStoreIds.Contains(x.MaCuaHang)),
            "Chọn cách nhận hàng cho từng cửa hàng có trong đơn.");
        if (!legacy)
            Require(string.IsNullOrWhiteSpace(r.MaKhuyenMai), "Dùng mã khuyến mãi theo từng cửa hàng, không dùng mã chung cùng lúc.");
        else
            Require(string.IsNullOrWhiteSpace(r.MaKhuyenMaiVanChuyen), "Mã miễn phí vận chuyển cần chọn cách nhận hàng theo từng cửa hàng.");
        var choices = new Dictionary<int, StoreChoice>();
        var addresses = new Dictionary<int, DiaChiNguoiMua>();
        foreach (var c in requested)
        {
            if (c.LoaiNhanHang == "DELIVERY")
            {
                Require(c.LoaiDichVu is "STANDARD" or "EXPRESS", "Chọn phương thức giao hàng hợp lệ.");
                if (!addresses.TryGetValue(c.MaDiaChi ?? 0, out var address))
                {
                    address = await db.DiaChiNguoiMua.SingleOrDefaultAsync(x => x.MaDiaChi == c.MaDiaChi && x.MaNguoiMua == buyerId && x.TrangThai == "ACTIVE", ct);
                    Require(address != null, "Delivery address must belong to buyer.");
                    addresses[address!.MaDiaChi] = address;
                }
                if (c.LoaiDichVu == "EXPRESS")
                {
                    var storeAddress = await db.CuaHang.Where(x => x.MaCuaHang == c.MaCuaHang).Select(x => x.DiaChi).SingleOrDefaultAsync(ct);
                    Require(StillGood.Api.V2.Domain.Shipping.ShippingArea.CanExpress(storeAddress, address!.DiaChi), "Hỏa tốc chỉ hỗ trợ giao trong cùng tỉnh/thành phố với cửa hàng. Vui lòng chọn giao tiêu chuẩn.");
                }
                if (legacy && r.MaDVVC.HasValue)
                    Require(await db.DonViVanChuyen.AnyAsync(x => x.MaDVVC == r.MaDVVC && x.TrangThai == "ACTIVE", ct), "Invalid carrier.");
                var deliveryEnabled = c.LoaiDichVu == "EXPRESS"
                    ? configuration.GetValue<bool>("Shipping:Express:Enabled")
                    : configuration.GetValue<bool>("Shipping:Standard:Enabled");
                Require(deliveryEnabled, "Phương thức giao hàng này chưa được cửa hàng hỗ trợ. Vui lòng chọn phương thức khác hoặc nhận tại cửa hàng.", 503);
                choices[c.MaCuaHang] = new StoreChoice("DELIVERY", address, c.LoaiDichVu, null, c.MaKhuyenMai);
            }
            else
            {
                Require(!string.IsNullOrWhiteSpace(buyer.SDT), "Vui lòng cập nhật số điện thoại trước khi chọn nhận tại cửa hàng.");
                var choice = c.PickupSlot ?? throw new ApiException(400, "Chọn khung giờ nhận hàng cho cửa hàng nhận tại quầy.");
                Require(choice.MaCuaHang == c.MaCuaHang, "Khung giờ không thuộc cửa hàng đã chọn.", 409);
                var slot = await db.KhungGioNhanHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaKhungGio == choice.MaKhungGio && x.TrangThai == "ACTIVE", ct)
                    ?? throw new ApiException(404, "Khung giờ không tồn tại hoặc đã ngừng nhận.");
                Require(slot.MaCuaHang == choice.MaCuaHang, "Khung giờ không thuộc cửa hàng đã chọn.", 409);
                var day = choice.NgayNhan;
                Require(day >= PickupSlotService.TodayVn() && day <= PickupSlotService.TodayVn().AddDays(1), "Chỉ được chọn ngày nhận hàng hôm nay hoặc ngày mai.");
                Require(slot.NgayApDung is DateOnly fixedDay ? fixedDay == day : slot.Thu == PickupSlotService.WeekdayVn(day), "Khung giờ không áp dụng cho ngày đã chọn.", 409);
                var start = PickupSlotService.SlotStartUtc(day, slot.GioBatDau);
                var end = PickupSlotService.SlotStartUtc(day, slot.GioKetThuc);
                Require(end > now, "Khung giờ này đã kết thúc. Vui lòng chọn khung giờ khác.", 409);
                if (start < now) start = now;
                choices[c.MaCuaHang] = new StoreChoice("STORE_PICKUP", null, null, (slot, day, start), c.MaKhuyenMai);
            }
        }
        var lines = new List<(ChiTietGioHang Item, LoSanPham Lot, SanPham Product, LotPrice Price)>();
        foreach (var (item, lot, p) in loaded)
        {
            await availability.CheckSellable(lot, p, item.SoLuong, now, ct);
            if (choices[p.MaCuaHang].Pickup is { } ps)
                Require(ps.Start < lot.HanSuDung && (!lot.LaGiaiCuuTrongNgay || ps.Start < lot.ThoiGianGiaiCuuKetThuc), $"Thời gian nhận vượt quá hạn sử dụng/hạn giải cứu của \"{p.TenSanPham}\". Vui lòng chọn thời gian sớm hơn.");
            lines.Add((item, lot, p, Pricing.Calculate(p, lot, now)));
        }
        foreach (var storeLines in lines.GroupBy(x => x.Product.MaCuaHang))
        {
            if (choices[storeLines.Key].Pickup is not { } ps) continue;
            var end = PickupSlotService.SlotStartUtc(ps.Day, ps.Slot.GioKetThuc);
            Require(StillGood.Api.V2.Domain.PickupRules.AllowsWindow(storeLines.Select(x => x.Lot), ps.Start, end, now),
                "Khung giờ nhận phải kết thúc trong 24 giờ nếu có lô hết hạn trong 7 ngày, hoặc 48 giờ với các lô còn lại, và trước hạn sử dụng/hạn giải cứu. Vui lòng chọn khung giờ sớm hơn.", 409);
        }
        // No order/reservation/voucher/payment writes occur before this gate.
        // Earlier idempotent results return above and never re-evaluate confirmed orders.
        var rollout = StillGood.Api.V2.Domain.Shipping.FulfillmentRollout.Read(configuration);
        var enforcedStores = loaded.GroupBy(x => x.Product.MaCuaHang).Where(g => rollout.Enforces(g.Key, g.Select(x => x.Product.MaSanPham))).Select(g => g.Key).ToHashSet();
        if (rollout.Mode != "DISABLED")
        {
            try
            {
                var evaluation = await shipping.Evaluate(new RequestActor(buyerId, "Buyer"),
                    new ShippingEvaluationRequest(items.Select(x => new CheckoutItemChoice(x.MaLo, x.SoLuong)).ToList(),
                        requested.ToList(), r.MaKhuyenMaiVanChuyen, r.MaKhuyenMaiSan), ct);
                var selectedOptions = requested.Select(s => evaluation.Options.Single(x => x.MaCuaHang == s.MaCuaHang
                    && x.Method == (s.LoaiNhanHang == "STORE_PICKUP" ? "STORE_PICKUP" : s.LoaiDichVu))).ToList();
                // No address, buyer identity or payment data in shadow telemetry.
                foreach (var option in selectedOptions)
                    logger.LogInformation("Fulfillment {Mode} store={Store} method={Method} status={Status} reasons={Reasons}",
                        rollout.Mode, option.MaCuaHang, option.Method, option.Status, string.Join(",", option.Reasons.Select(x => x.Code).Distinct()));
                if (selectedOptions.Any(x => enforcedStores.Contains(x.MaCuaHang) && !x.CanSelect))
                    throw new ApiException(409, "Phương thức nhận hàng chưa đáp ứng điều kiện. Vui lòng xem lý do theo từng cửa hàng.", "FULFILLMENT_UNAVAILABLE") { Details = evaluation };
                if (enforcedStores.Count > 0 && r.XacNhanGiaoHang != evaluation.Confirmation)
                    throw new ApiException(409, "Thông tin giao hàng đã thay đổi hoặc chưa được xác nhận. Vui lòng xem thông tin mới và xác nhận lại.", "FULFILLMENT_RECONFIRM") { Details = evaluation };
            }
            catch (Exception e) when (enforcedStores.Count == 0 && !ct.IsCancellationRequested)
            {
                // Diagnostic failure must not break the pre-B.2 checkout path.
                logger.LogWarning("Fulfillment diagnostic evaluation failed ({ErrorType}); legacy checks remain active.", e.GetType().Name);
            }
        }
        var policy = StillGood.Api.V2.Domain.PaymentPolicy.Allowed(lines.Select(x => (x.Lot.HanSuDung, x.Lot.LaGiaiCuuTrongNgay)), now);
        Require(policy.ChoPhep.Contains(r.PhuongThucThanhToan == "PAYOS" ? "MOMO" : r.PhuongThucThanhToan), policy.LyDo ?? "Phương thức thanh toán không hợp lệ cho đơn này.", 409);
        // Reserved (and SoLuongDaDung incremented) before any DonHang exists,
        // since each order's TongTien/SoTienCOD must already reflect its
        // discount share at creation time. A store-scoped code applies to its own
        // store only; the legacy shared code may span stores.
        // Every discount is split by who funds it and spread over the order lines right here, so the
        // order stores its own financial snapshot. Settlement and refunds later read that snapshot and
        // never re-derive anything from the (editable) voucher.
        var applied = new List<AppliedVoucher>();
        var lineValue = lines.Select(x => x.Price.GiaBan * x.Item.SoLuong).ToArray();
        var lineSeller = new decimal[lines.Count];
        var linePlatform = new decimal[lines.Count];
        void Apply(VoucherReservation reservation, int store, decimal discount)
        {
            if (discount <= 0)
                return;
            var (sellerPart, platformPart) = FundingSource.Split(discount, reservation.TyLeNguoiBanChiu);
            var idx = Enumerable.Range(0, lines.Count).Where(i => lines[i].Product.MaCuaHang == store
                && (reservation.EligibleLotIds == null || reservation.EligibleLotIds.Contains(lines[i].Lot.MaLo))).ToList();
            var room = idx.Select(i => lineValue[i] - lineSeller[i] - linePlatform[i]).ToList();
            var sellerShare = PromotionAllocator.Allocate(sellerPart, room);
            var platformShare = PromotionAllocator.Allocate(platformPart, room.Select((v, k) => v - sellerShare[k]).ToList());
            for (var k = 0; k < idx.Count; k++)
            {
                lineSeller[idx[k]] += sellerShare[k];
                linePlatform[idx[k]] += platformShare[k];
            }
            applied.Add(new AppliedVoucher(store, reservation.MaKhuyenMai, sellerPart, platformPart));
        }
        List<(int MaLo, int MaCuaHang, decimal ThanhTien)> Remaining() =>
            lines.Select((x, i) => (x.Lot.MaLo, x.Product.MaCuaHang, lineValue[i] - lineSeller[i] - linePlatform[i])).ToList();
        // Free-shipping code (platform funded). The fee of each delivered store is quoted here with the same formula the
        // shipment is priced with later, so what the code was judged on is what is charged.
        var shipFees = new Dictionary<int, decimal>();
        VoucherReservation? shipVoucher = null;
        if (legacy)
        {
            if (await vouchers.Reserve(buyerId, r.MaKhuyenMai, Remaining(), ct) is { } shared)
                foreach (var (store, amount) in shared.PerStore)
                    Apply(shared, store, amount);
        }
        else
        {
            foreach (var (store, choice) in choices.Where(x => !string.IsNullOrWhiteSpace(x.Value.Voucher)))
                if (await vouchers.Reserve(buyerId, choice.Voucher, Remaining(), ct, store) is { } own)
                    Apply(own, store, own.PerStore.GetValueOrDefault(store));
            // A platform code stacks on top of the shop codes; it is judged on what is still payable.
            if (await vouchers.Reserve(buyerId, r.MaKhuyenMaiSan, Remaining(), ct, platformOnly: true) is { } platform)
                foreach (var (store, amount) in platform.PerStore)
                    Apply(platform, store, amount);
            if (!string.IsNullOrWhiteSpace(r.MaKhuyenMaiVanChuyen))
            {
                var deliveredStores = choices.Where(x => x.Value.Loai == "DELIVERY").Select(x => x.Key).ToList();
                var storeRows = await db.CuaHang.AsNoTracking().Where(s => deliveredStores.Contains(s.MaCuaHang)).ToDictionaryAsync(s => s.MaCuaHang, ct);
                foreach (var store in deliveredStores)
                {
                    var address = choices[store].Address!;
                    var grams = lines.Where(x => x.Product.MaCuaHang == store).Sum(x => (x.Product.TrongLuongGram ?? 500) * x.Item.SoLuong);
                    var distance = StillGood.Api.V2.Domain.ShippingPricing.DistanceKm(storeRows[store].ViDo, storeRows[store].KinhDo, address.ViDo, address.KinhDo);
                    shipFees[store] = StillGood.Api.V2.Domain.ShippingPricing.Fee(choices[store].Method!, distance, grams);
                }
                shipVoucher = await vouchers.ReserveShipping(buyerId, r.MaKhuyenMaiVanChuyen, Remaining(), shipFees, ct);
            }
        }
        // Financial self-check before anything is written: what was spread over the lines must equal, to the
        // đồng, what was granted per voucher and per store, and no line may be discounted below zero. If this
        // ever fails the checkout is rolled back rather than books a drifting amount.
        Require(lineSeller.Sum() == applied.Sum(a => a.Seller) && linePlatform.Sum() == applied.Sum(a => a.Platform), "Phân bổ khuyến mãi không khớp tổng giảm giá.", 500);
        Require(Enumerable.Range(0, lines.Count).All(i => lineSeller[i] >= 0 && linePlatform[i] >= 0 && lineSeller[i] + linePlatform[i] <= lineValue[i]), "Phân bổ khuyến mãi vượt giá trị dòng hàng.", 500);
        Require(applied.GroupBy(a => a.Store).All(g => Enumerable.Range(0, lines.Count).Where(i => lines[i].Product.MaCuaHang == g.Key).Sum(i => lineSeller[i] + linePlatform[i]) == g.Sum(a => a.Seller + a.Platform)), "Phân bổ khuyến mãi theo cửa hàng không khớp.", 500);
        var totalDiscount = applied.Sum(a => a.Seller + a.Platform);
        var group = new NhomDonHang
        {
            MaNhomDonHang = Guid.NewGuid(),
            MaNguoiMua = buyerId,
            TongTienHang = lines.Sum(x => x.Price.GiaBan * x.Item.SoLuong),
            TongPhiVanChuyen = 0,
            TrangThaiThanhToan = "UNPAID"
        };
        group.TongGiamGia = totalDiscount;
        group.TongThanhToan = group.TongTienHang + group.TongPhiVanChuyen - totalDiscount;
        db.NhomDonHang.Add(group);
        await db.SaveChangesAsync(ct);
        var orders = new List<DonHang>();
        var newOrderQuantities = new Dictionary<DonHang, int>();
        foreach (var storeLines in lines.GroupBy(x => x.Product.MaCuaHang))
        {
            var total = storeLines.Sum(x => x.Price.GiaBan * x.Item.SoLuong);
            var choice = choices[storeLines.Key];
            var address = choice.Address;
            var storeVouchers = applied.Where(a => a.Store == storeLines.Key).ToList();
            var sellerDiscount = storeVouchers.Sum(a => a.Seller);
            var platformDiscount = storeVouchers.Sum(a => a.Platform);
            var discount = sellerDiscount + platformDiscount;
            var isDemoOrder = storeLines.Any(x => x.Product.MaSKU != null && (x.Product.MaSKU.StartsWith("V3-DEMO-") || x.Product.MaSKU.StartsWith("TEST-")))
                || storeLines.Any(x => x.Product.TenSanPham.Contains("Demo", StringComparison.OrdinalIgnoreCase) || x.Product.TenSanPham.Contains("thử nghiệm", StringComparison.OrdinalIgnoreCase));
            var note = isDemoOrder
                ? "[DEMO ORDER - ĐỒ ÁN TỐT NGHIỆP - KHÔNG GIAO THỰC TẾ]" + (string.IsNullOrWhiteSpace(r.GhiChu) ? "" : " | " + r.GhiChu)
                : r.GhiChu;
            var order = new DonHang
            {
                MaNhomDonHang = group.MaNhomDonHang,
                MaNguoiMua = buyerId,
                MaCuaHang = storeLines.Key,
                MaDiaChiNguon = address?.MaDiaChi,
                LoaiNhanHang = choice.Loai,
                TenNguoiNhan = address?.TenNguoiNhan ?? buyer.HoVaTen,
                SDTNguoiNhan = address?.SDT ?? buyer.SDT!,
                DiaChiNhan = address?.DiaChi,
                KinhDoNhan = address?.KinhDo,
                ViDoNhan = address?.ViDo,
                TienHang = total,
                GiamGia = discount,
                GiamGiaNguoiBan = sellerDiscount,
                GiamGiaSan = platformDiscount,
                TongTien = total - discount,
                TrangThaiDonHang = r.PhuongThucThanhToan is "MOMO" or "PAYOS" ? "PENDING_PAYMENT" : "PENDING_CONFIRMATION",
                TrangThaiThanhToan = "UNPAID",
                GhiChu = note
            };
            db.DonHang.Add(order);
            await db.SaveChangesAsync(ct);
            foreach (var v in storeVouchers)
                vouchers.RecordUsage(v.MaKhuyenMai, buyerId, order.MaDonHang, group.MaNhomDonHang, v.Seller, v.Platform);
            orders.Add(order);
            newOrderQuantities[order] = storeLines.Sum(x => x.Item.SoLuong);
            foreach (var line in storeLines)
            {
                line.Lot.SoLuongTon -= line.Item.SoLuong;
                line.Lot.SoLuongDaGiu += line.Item.SoLuong;
                if (line.Lot.SoLuongTon == 0)
                    line.Lot.TrangThai = "SOLD_OUT";
                db.ChiTietDonHang.Add(new ChiTietDonHang
                {
                    MaDonHang = order.MaDonHang,
                    MaLo = line.Lot.MaLo,
                    MucDoCanHanLucBan = ExpiryRules.Level(line.Lot.HanSuDung, now),
                    HanSuDungLucBan = line.Lot.HanSuDung,
                    ThoiDiemBan = now,
                    TenSanPhamSnapshot = line.Product.TenSanPham,
                    HinhAnhSnapshot = line.Lot.HinhAnh ?? line.Product.HinhAnh,
                    DonGiaGoc = line.Price.GiaGoc,
                    DonGia = line.Price.GiaBan,
                    PhanTramGiam = line.Price.PhanTramGiam,
                    SoLuong = line.Item.SoLuong,
                    GiamGiaNguoiBan = lineSeller[lines.IndexOf(line)],
                    GiamGiaSan = linePlatform[lines.IndexOf(line)]
                });
            }
            if (choice.Loai == "DELIVERY")
            {
                var delivery = new DonGiaoTanNoi
                {
                    MaDonHang = order.MaDonHang,
                    MaDVVC = r.MaDVVC,
                    LoaiDichVu = choice.Method!,
                    TrangThaiVanChuyen = "WAITING_ASSIGNMENT",
                    SoTienCOD = r.PhuongThucThanhToan == "CASH" ? total - discount : 0
                };
                db.DonGiaoTanNoi.Add(delivery);
                // Auto-dispatch at checkout like Shopee, instead of leaving it for
                // the seller to choose a carrier later. PrepareShipment fixes the
                // fee here, before payment creation, even when no carrier is available.
                var weightGrams = storeLines.Sum(x => (x.Product.TrongLuongGram ?? StillGood.Api.V2.Domain.ShippingPricing.DefaultProductWeightGram) * x.Item.SoLuong);
                await shipping.PrepareShipment(order, delivery, weightGrams, r.MaDVVC, ct);
                // PrepareShipment charged the full fee. A free-shipping code covers part of it: the buyer pays the rest
                // (order.PhiVanChuyen is what the buyer pays), the carrier's full fee stays on the shipment, and the
                // platform-funded part is kept as a snapshot. CK_DonHang_Tien / CK_NhomDonHang_Tien keep holding.
                if (shipVoucher != null && shipVoucher.PerStore.GetValueOrDefault(storeLines.Key) is var cover and > 0)
                {
                    Require(delivery.PhiVanChuyen == shipFees.GetValueOrDefault(storeLines.Key), "Phí vận chuyển đã thay đổi, vui lòng thử lại.", 409);
                    order.GiamPhiVanChuyen = cover;
                    order.PhiVanChuyen -= cover;
                    order.TongTien -= cover;
                    if (delivery.SoTienCOD > 0)
                        delivery.SoTienCOD = order.TongTien;
                    group.TongPhiVanChuyen -= cover;
                    group.TongThanhToan -= cover;
                    vouchers.RecordUsage(shipVoucher.MaKhuyenMai, buyerId, order.MaDonHang, group.MaNhomDonHang, 0, 0, cover);
                }
            }
            else
            {
                var ps = choice.Pickup!.Value;
                await pickupSlots.Reserve(ps.Slot.MaKhungGio, ps.Day, ct);
                db.DonTuDenCuaHang.Add(new DonTuDenCuaHang
                {
                    MaDonHang = order.MaDonHang,
                    MaXacNhan = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(10)),
                    ThoiGianNhanDuKien = ps.Start,
                    MaKhungGio = ps.Slot.MaKhungGio,
                    NgayNhan = ps.Day,
                    HanNhan = StillGood.Api.V2.Domain.PickupRules.CheckoutDeadline(storeLines.Select(x => x.Lot), now)
                });
            }
            AddOrderHistory(order, null, "BUYER", buyerId, r.PhuongThucThanhToan + " checkout");
        }
        if (r.PhuongThucThanhToan == "MOMO")
            Require(group.TongThanhToan >= 1000 && group.TongThanhToan <= 50000000 && decimal.Truncate(group.TongThanhToan) == group.TongThanhToan, "MoMo requires integer VND between 1,000 and 50,000,000.");
        // Paying with the wallet takes the money right here, in the same transaction that creates the orders: if the balance is
        // short, the debit throws and the whole checkout (orders, stock, vouchers) is rolled back, so nothing is left half-paid.
        if (r.PhuongThucThanhToan == "PAYOS")
            Require(group.TongThanhToan >= 1000 && group.TongThanhToan <= 50000000 && decimal.Truncate(group.TongThanhToan) == group.TongThanhToan, "payOS requires integer VND between 1,000 and 50,000,000.");
        var byWallet = r.PhuongThucThanhToan == "WALLET";
        if (byWallet)
        {
            if (group.TongThanhToan > 0)
                await buyerWallet.Debit(buyerId, group.TongThanhToan, group.MaNhomDonHang, orders.Count == 1 ? orders[0].MaDonHang : null,
                    "Thanh toán đơn hàng " + string.Join(", ", orders.Select(o => "#" + o.MaDonHang)), ct);
            group.TrangThaiThanhToan = "PAID";
            foreach (var o in orders)
            {
                o.TrangThaiThanhToan = "PAID";
                AddOrderHistory(o, o.TrangThaiDonHang, "BUYER", buyerId, "Đã thanh toán bằng Ví StillGood");
            }
        }
        var requestFingerprint = ComputeRequestFingerprint(buyerId, r, items.Select(x => (x.MaLo, x.SoLuong)));
        db.GiaoDichThanhToan.Add(new GiaoDichThanhToan
        {
            MaNhomDonHang = group.MaNhomDonHang,
            PhuongThuc = r.PhuongThucThanhToan == "PAYOS" ? "BANK_TRANSFER" : r.PhuongThucThanhToan,
            MaDonHangDoiTac = r.PhuongThucThanhToan == "PAYOS" ? (100000000000000L + RandomNumberGenerator.GetInt32(1, int.MaxValue) * 100000L + RandomNumberGenerator.GetInt32(100000)).ToString(System.Globalization.CultureInfo.InvariantCulture) : group.MaNhomDonHang.ToString(),
            MaYeuCau = !string.IsNullOrWhiteSpace(r.MaYeuCauThanhToan) ? r.MaYeuCauThanhToan : Guid.NewGuid().ToString(),
            MaGiaoDichDoiTac = byWallet ? "WALLET-" + group.MaNhomDonHang.ToString("N") : null,
            SoTien = group.TongThanhToan,
            TrangThai = byWallet ? "PAID" : "PENDING",
            ThoiGianThanhToan = byWallet ? now : null,
            ThoiGianTao = now,
            // An unpaid online checkout only holds stock and voucher slots until this moment;
            // HandleStalePayments cancels it after that and gives everything back.
            ThoiGianHetHan = r.PhuongThucThanhToan is "MOMO" or "PAYOS" ? now.AddMinutes(MomoPendingMinutes) : null,
            RawResponse = JsonSerializer.Serialize(new { idempotencyFingerprint = requestFingerprint })
        });
        db.ChiTietGioHang.RemoveRange(items);
        await db.SaveChangesAsync(ct);
        // Cash and wallet orders are real the moment they exist (the wallet money is already taken), so their voucher use is
        // final now. MoMo orders keep the slot RESERVED until the gateway confirms payment (see MoMoPaymentService.Notify).
        if (r.PhuongThucThanhToan is "CASH" or "WALLET")
            await vouchers.CommitGroup(group.MaNhomDonHang, ct);
        await tx.CommitAsync(ct);
        if (r.PhuongThucThanhToan is "CASH" or "WALLET")
            foreach (var (order, quantity) in newOrderQuantities)
                await NotifySellerOfNewOrder(order, quantity, ct);
        return new
        {
            group.MaNhomDonHang,
            group.TongThanhToan,
            orders,
            soDuVi = byWallet ? await buyerWallet.Balance(buyerId, ct) : (decimal?)null
        };
    }

    public async Task<object> PaymentOptions(int buyerId, PaymentOptionsRequest r, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var cart = await db.GioHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaNguoiMua == buyerId, ct);
        var lotIds = cart == null ? new List<int>() : await db.ChiTietGioHang.AsNoTracking()
            .Where(x => x.MaGioHang == cart.MaGioHang && (r.MaLoList == null || r.MaLoList.Count == 0 || r.MaLoList.Contains(x.MaLo)))
            .Select(x => x.MaLo).ToListAsync(ct);
        var lots = await db.LoSanPham.AsNoTracking().Where(x => lotIds.Contains(x.MaLo))
            .Select(x => new { x.HanSuDung, x.LaGiaiCuuTrongNgay }).ToListAsync(ct);
        var policy = StillGood.Api.V2.Domain.PaymentPolicy.Allowed(lots.Select(x => (x.HanSuDung, x.LaGiaiCuuTrongNgay)), now);
        var methods = policy.ChoPhep.ToList();
        if (new StillGood.Api.V2.Integrations.PayOS.PayosSettings(configuration).Enabled) methods.Insert(0, "PAYOS");
        return new { choPhep = methods, lyDo = policy.LyDo };
    }

    public async Task<object> VerifyPickup(int sellerId, PickupVerifyRequest r, CancellationToken ct)
    {
        int maDonHang;
        string maXacNhan;
        if (!string.IsNullOrWhiteSpace(r.QrPayload))
        {
            var parts = r.QrPayload.Trim().Split(':');
            Require(parts.Length == 4 && parts[0] == "stillgood" && parts[1] == "pickup" && int.TryParse(parts[2], out _), "Mã QR không hợp lệ.");
            maDonHang = int.Parse(parts[2]);
            maXacNhan = parts[3];
        }
        else
        {
            Require(r.MaDonHang is > 0 && !string.IsNullOrWhiteSpace(r.MaXacNhan), "Nhập mã đơn và mã pickup.");
            maDonHang = r.MaDonHang!.Value;
            maXacNhan = r.MaXacNhan!;
        }
        var order = await db.DonHang.AsNoTracking().Where(x => x.MaDonHang == maDonHang && db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == sellerId))
            .SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Không tìm thấy đơn hàng của cửa hàng bạn.");
        Require(order.LoaiNhanHang == "STORE_PICKUP", "Đơn này không phải nhận tại cửa hàng.");
        Require(order.TrangThaiDonHang == "READY_FOR_PICKUP", "Đơn chưa sẵn sàng để nhận hàng.", 409);
        var pickup = await db.DonTuDenCuaHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == maDonHang, ct) ?? throw new ApiException(404, "Không tìm thấy thông tin nhận hàng.");
        Require(string.Equals(pickup.MaXacNhan, maXacNhan.Trim(), StringComparison.OrdinalIgnoreCase), "Mã pickup không đúng. Vui lòng kiểm tra lại với khách hàng.", 409);
        var soMatHang = await db.ChiTietDonHang.Where(x => x.MaDonHang == maDonHang).SumAsync(x => x.SoLuong, ct);
        return new
        {
            maDonHang,
            tenNguoiNhan = order.TenNguoiNhan,
            soMatHang,
            tongTien = order.TongTien,
            trangThaiThanhToan = order.TrangThaiThanhToan,
            hanNhan = pickup.HanNhan,
            quaHan = DateTime.UtcNow >= pickup.HanNhan,
        };
    }

    private void AddOrderHistory(DonHang order, string? old, string actor, int id, string? note) => db.LichSuDonHang.Add(new LichSuDonHang
    {
        MaDonHang = order.MaDonHang,
        TrangThaiCu = old,
        TrangThaiMoi = order.TrangThaiDonHang,
        NguoiThucHienLoai = actor,
        NguoiThucHienId = id,
        GhiChu = note
    });

    public async Task<DonHang> ChangeOrder(int id, int actorId, bool buyer, StatusRequest r, CancellationToken ct, bool trustedCompletion = false, string? trustedCompletionActor = null)
    {
        // A buyer's cancel may hit an online checkout whose payment is still open. Every path that changes a payment takes the
        // payment row BEFORE the order (IPN, Create, sweeper), so the group is found with a plain read first, outside the
        // transaction (it holds no lock), and the payment is locked as the first statement inside it.
        Guid? cancelGroup = null;
        if (buyer && r.TrangThai == "CANCELLED")
            cancelGroup = await db.DonHang.AsNoTracking().Where(x => x.MaDonHang == id && x.MaNguoiMua == actorId).Select(x => (Guid?)x.MaNhomDonHang).SingleOrDefaultAsync(ct);
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (cancelGroup is Guid groupId)
        {
            var momo = await db.LockOnlinePayment(groupId, ct);
            // The payment, not the order's copy of its status, says whether money was taken: PENDING is "not paid yet" whether or
            // not a PayUrl exists or a Create is in flight. PAID (or anything settled) falls through to the refund rules below.
            if (momo is { TrangThai: "PENDING" })
            {
                var pending = await db.DonHang.SingleOrDefaultAsync(x => x.MaDonHang == id && x.MaNguoiMua == actorId, ct) ?? throw new ApiException(404, "Order not found.");
                Require(pending.TrangThaiDonHang == "PENDING_PAYMENT", "Buyer cannot change this order state.", 409);
                // GiaoDichThanhToan.SoTien covers the whole checkout, so a MoMo checkout is cancelled as a whole, never one order of it.
                var cancelled = await CancelUnpaidGroup(groupId, string.IsNullOrWhiteSpace(r.LyDo) ? "Người mua hủy đơn chưa thanh toán MoMo." : r.LyDo, "CANCELLED", ct, "BUYER", actorId);
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                await NotifyUnpaidCancelled(cancelled, "Người mua đã hủy đơn.", ct);
                return pending;
            }
        }
        var q = db.DonHang.Where(x => x.MaDonHang == id);
        if (buyer)
            q = q.Where(x => x.MaNguoiMua == actorId);
        else
            q = q.Where(x => db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == actorId));
        var order = await q.SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Order not found.");
        var old = order.TrangThaiDonHang;
        if (buyer)
            Require(r.TrangThai == "CANCELLED" && old is "PENDING_PAYMENT" or "PENDING_CONFIRMATION", "Buyer cannot change this order state.", 409);
        else
        {
            var allowed = old switch
            {
                "PENDING_CONFIRMATION" => new[] { "CONFIRMED", "CANCELLED" },
                "CONFIRMED" => ["PREPARING", "CANCELLED"],
                "PREPARING" => new[] { order.LoaiNhanHang == "DELIVERY" ? "READY_FOR_DELIVERY" : "READY_FOR_PICKUP", "CANCELLED" },
                "READY_FOR_DELIVERY" => ["SHIPPING"],
                "SHIPPING" => Array.Empty<string>(),
                "READY_FOR_PICKUP" => Array.Empty<string>(),
                _ => Array.Empty<string>()
            };
            // Completing a SHIPPING/READY_FOR_PICKUP order is deliberately excluded from the
            // seller-driven transitions above: a seller self-reporting "delivered" with no proof
            // would let them collect payout without the order ever actually reaching the buyer.
            // It can only happen through a verified path — the buyer's pickup code (ConfirmPickup)
            // or the carrier's own delivery webhook (CompleteFromDelivery) — both pass trustedCompletion.
            var trustedCompleting = trustedCompletion && r.TrangThai == "COMPLETED" && old is "SHIPPING" or "READY_FOR_PICKUP";
            Require(trustedCompleting || allowed.Contains(r.TrangThai), "Invalid order state transition.", 409);
        }
        // A delivery order on the shipper workflow is moved forward by the logistics, never by a seller's own claim.
        if (!buyer && !trustedCompletion && order.LoaiNhanHang == "DELIVERY" && r.TrangThai is "SHIPPING" or "COMPLETED" or "RETURN_PENDING" or "RETURNED"
            && await db.DonGiaoTanNoi.AsNoTracking().AnyAsync(x => x.MaDonHang == id && x.PhienBanQuyTrinh == 2, ct))
            throw new ApiException(409, "Đơn giao tận nơi do đơn vị vận chuyển cập nhật: người bán không thể tự chuyển sang trạng thái này.", "LOGISTICS_CONTROLLED");
        await ApplyOrderChange(order, r, ct);
        AddOrderHistory(order, old, buyer ? "BUYER" : trustedCompletion ? trustedCompletionActor ?? "SELLER" : "SELLER", actorId, r.LyDo);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        await NotifyStatusChange(order, buyer, r.TrangThai, r.LyDo, ct);
        return order;
    }

    private static readonly (string From, string To)[] LogisticsTransitions =
    [
        ("READY_FOR_DELIVERY", "SHIPPING"), ("SHIPPING", "COMPLETED"), ("SHIPPING", "RETURN_PENDING"), ("RETURN_PENDING", "RETURNED"),
    ];

    // The shipping workflow's entry into the order state machine. The caller (ShippingWorkflowService) owns the
    // Serializable transaction and the SaveChanges; this only applies the change, with the same stock, payment
    // and settlement side effects as any other completion (settlement stays exactly-once, see WalletService).
    public async Task<DonHang> ChangeOrderWithinTransaction(int id, StatusRequest r, string actorLabel, int actorId, CancellationToken ct)
    {
        Require(db.Database.CurrentTransaction != null, "A transaction is required.", 500);
        var order = await db.DonHang.SingleOrDefaultAsync(x => x.MaDonHang == id, ct) ?? throw new ApiException(404, "Order not found.");
        var old = order.TrangThaiDonHang;
        Require(order.LoaiNhanHang == "DELIVERY" && LogisticsTransitions.Contains((old, r.TrangThai)), "Invalid order state transition.", 409, "ILLEGAL_ORDER_TRANSITION");
        await ApplyOrderChange(order, r, ct, fromLogistics: true);
        AddOrderHistory(order, old, actorLabel, actorId, r.LyDo);
        return order;
    }

    // Applies one status change to an order that is already loaded and validated by the caller: stock, voucher,
    // payment and settlement side effects included. It neither opens a transaction nor saves: the caller does both
    // (ChangeOrder for seller/buyer actions, ChangeOrderWithinTransaction for the shipping workflow).
    private async Task ApplyOrderChange(DonHang order, StatusRequest r, CancellationToken ct, bool fromLogistics = false)
    {
        var id = order.MaDonHang;
        if (r.TrangThai == "CANCELLED")
            Require(order.TrangThaiThanhToan == "UNPAID", "Paid cancellation requires the refund workflow.", 409);
        var details = await db.ChiTietDonHang.Where(x => x.MaDonHang == id).OrderBy(x => x.MaLo).ToListAsync(ct);
        var now = DateTime.UtcNow;
        // Goods already on the road (or coming back) never touch stock here: expiry is not re-checked, and returned
        // goods are NOT put back on sale. That is the seller's decision after inspecting them.
        var stockUntouched = fromLogistics && r.TrangThai is "SHIPPING" or "RETURN_PENDING" or "RETURNED";
        var stockLots = await InventoryBatch.LoadTrackedLots(db, stockUntouched ? [] : details.Select(x => x.MaLo), ct);
        foreach (var line in stockUntouched ? [] : details)
        {
            var lot = stockLots[line.MaLo];
            if (r.TrangThai != "CANCELLED")
                Require(lot.HanSuDung > now && lot.TrangThai is not "EXPIRED" and not "DISPOSED" && (!lot.LaGiaiCuuTrongNgay || lot.ThoiGianGiaiCuuKetThuc > now), "Sản phẩm trong đơn đã hết hạn sử dụng. Vui lòng hủy đơn thay vì xác nhận.", 409);
            if (r.TrangThai is "CANCELLED" or "COMPLETED")
            {
                Require(lot.SoLuongDaGiu >= line.SoLuong, "Reservation mismatch.", 409);
                lot.SoLuongDaGiu -= line.SoLuong;
                if (r.TrangThai == "CANCELLED")
                {
                    lot.SoLuongTon += line.SoLuong;
                    if (lot.TrangThai == "SOLD_OUT" && lot.HanSuDung > now)
                        lot.TrangThai = "ACTIVE";
                }
            }
        }
        if (r.TrangThai == "CANCELLED" && order.LoaiNhanHang == "STORE_PICKUP")
        {
            var booked = await db.DonTuDenCuaHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == id, ct);
            if (booked?.MaKhungGio is int slotId && booked.NgayNhan is DateOnly day)
                await pickupSlots.Release(slotId, day, ct);
        }
        // A cancelled order never consumed its voucher: hand the slot back (no-op when it used none).
        if (r.TrangThai == "CANCELLED")
            await vouchers.ReleaseOrder(id, ct);
        order.TrangThaiDonHang = r.TrangThai;
        order.UpdatedAt = now;
        if (order.LoaiNhanHang == "DELIVERY")
        {
            // The order and its shipment never disagree: cancelling closes the shipment (and tells the carrier),
            // and "ready" puts it in the carrier's pickup queue.
            if (r.TrangThai == "CANCELLED")
                await ShipmentOps.CancelForOrder(db, id, "ORDER_CANCELLED", now, ct);
            else if (r.TrangThai == "READY_FOR_DELIVERY" && !fromLogistics)
                await ShipmentOps.MarkReady(db, id, now, ct);
        }
        if (r.TrangThai == "COMPLETED")
        {
            // CASH receipt is confirmed by seller; MOMO must already be settled by verified IPN.
            var payment = await db.GiaoDichThanhToan.SingleOrDefaultAsync(x => x.MaNhomDonHang == order.MaNhomDonHang, ct);
            Require(payment != null && (payment.PhuongThuc == "CASH" || payment.TrangThai == "PAID" && order.TrangThaiThanhToan == "PAID"), "Online payment completion requires verified gateway callback.", 409);
            order.TrangThaiThanhToan = "PAID";
            var groupOrders = await db.DonHang.Where(x => x.MaNhomDonHang == order.MaNhomDonHang).ToListAsync(ct);
            if (groupOrders.All(x => x.TrangThaiDonHang is "COMPLETED" or "CANCELLED") && groupOrders.All(x => x.TrangThaiDonHang != "CANCELLED"))
            {
                var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == order.MaNhomDonHang, ct);
                group.TrangThaiThanhToan = "PAID";
                payment!.TrangThai = "PAID";
                payment.ThoiGianThanhToan = now;
            }
            if (order.LoaiNhanHang == "STORE_PICKUP")
            {
                var pickup = await db.DonTuDenCuaHang.SingleAsync(x => x.MaDonHang == id, ct);
                var lotDeadline = StillGood.Api.V2.Domain.PickupRules.Deadline(stockLots.Values);
                var deadline = StillGood.Api.V2.Domain.PickupRules.EffectiveDeadline(pickup.HanNhan, pickup.ThoiGianNhanDuKien, lotDeadline);
                Require(now < deadline, "Đã quá hạn nhận hàng an toàn của sản phẩm. Không thể hoàn tất đơn.", 409);
                pickup.HanNhan = deadline;
                pickup.ThoiGianNhanThucTe = now;
            }
            await wallet.CreditCompleted(order, payment!.PhuongThuc, ct);
        }
    }

    private static readonly string[] UnfulfilledStatuses = ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY_FOR_DELIVERY", "READY_FOR_PICKUP"];

    // Runs periodically (ExpiredReservationWorker). An order can sit unconfirmed long enough for
    // its reserved lot to pass HanSuDung; ChangeOrder already blocks seller actions on it ("Reserved
    // lot expired; cancel order instead."), but nobody was ever told *why* unless the seller tried
    // and read that error. This proactively cancels the unpaid case (same outcome the seller would
    // have chosen anyway) and notifies both sides either way, instead of leaving it as a silent trap.
    public async Task HandleExpiredReservations(DateTime now, CancellationToken ct)
    {
        var candidateIds = await (from o in db.DonHang.AsNoTracking()
                                   where UnfulfilledStatuses.Contains(o.TrangThaiDonHang)
                                   where db.ChiTietDonHang.Any(d => d.MaDonHang == o.MaDonHang &&
                                       db.LoSanPham.Any(l => l.MaLo == d.MaLo &&
                                           (l.HanSuDung <= now || l.TrangThai == "EXPIRED" || l.TrangThai == "DISPOSED" ||
                                            (l.LaGiaiCuuTrongNgay && l.ThoiGianGiaiCuuKetThuc != null && l.ThoiGianGiaiCuuKetThuc <= now))))
                                   select o.MaDonHang).ToListAsync(ct);
        foreach (var id in candidateIds)
            await HandleOneExpiredReservation(id, now, ct);
        await HandleStalePayments(now, ct);
    }

    // An online checkout the buyer never paid holds stock, a pickup slot and a voucher slot. Past its
    // ThoiGianHetHan nobody can still be mid-payment (MoMo expires the link), so cancel it and give all
    // of that back. A late payment that still arrives is caught by MoMoPaymentService.Notify, which
    // refunds instead of resurrecting the order.
    public async Task HandleStalePayments(DateTime now, CancellationToken ct)
    {
        var fallback = now.AddMinutes(-MomoPendingMinutes);
        // Work in batches so a backlog never loads thousands of rows at once, and isolate each checkout: one
        // that fails (a deadlock with another instance, a bad row) is logged and skipped for this pass instead
        // of stopping the rest. Several API instances may run this at the same time; that is safe because each
        // checkout is cancelled inside its own serializable transaction that first re-checks the payment is
        // still PENDING, so whichever instance gets there second finds nothing left to do.
        var skipped = new HashSet<Guid>();
        var cancelledGroups = 0;
        for (var batch = 0; batch < 20; batch++)
        {
            var groups = await db.GiaoDichThanhToan.AsNoTracking()
                .Where(x => (x.PhuongThuc == "MOMO" || x.PhuongThuc == "BANK_TRANSFER") && x.TrangThai == "PENDING" && (x.ThoiGianHetHan != null ? x.ThoiGianHetHan <= now : x.ThoiGianTao <= fallback))
                .Where(x => !skipped.Contains(x.MaNhomDonHang))
                .OrderBy(x => x.MaGiaoDich).Select(x => x.MaNhomDonHang).Take(100).ToListAsync(ct);
            if (groups.Count == 0)
                break;
            foreach (var groupId in groups)
            {
                try
                {
                    await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
                    var cancelled = await CancelUnpaidGroup(groupId, "Quá thời hạn thanh toán MoMo; đơn tự động hủy.", "EXPIRED", ct);
                    await db.SaveChangesAsync(ct);
                    await tx.CommitAsync(ct);
                    if (cancelled.Count > 0)
                    {
                        cancelledGroups++;
                        logger.LogInformation("Expired unpaid MoMo checkout {Group}: {Orders} order(s) cancelled, stock/voucher/slot released.", groupId, cancelled.Count);
                    }
                    await NotifyUnpaidCancelled(cancelled, "Quá thời hạn thanh toán MoMo.", ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    skipped.Add(groupId);
                    db.ChangeTracker.Clear();
                    logger.LogWarning(ex, "Could not expire unpaid MoMo checkout {Group}; it will be retried on the next pass.", groupId);
                }
            }
        }
        if (cancelledGroups > 0 || skipped.Count > 0)
            logger.LogInformation("Stale MoMo payment pass finished: {Cancelled} checkout(s) expired, {Skipped} skipped.", cancelledGroups, skipped.Count);
    }

    // Cancels every still-unpaid order of an online checkout and returns what it was holding. The caller
    // owns the transaction and the SaveChanges. Only touches PENDING_PAYMENT orders of a PENDING payment,
    // so it can never cancel something that was paid or already moved on.
    public async Task<List<DonHang>> CancelUnpaidGroup(Guid groupId, string note, string paymentStatus, CancellationToken ct, string actorLabel = "SYSTEM", int? actorId = null)
    {
        // Already locked (and tracked) by a caller that took the payment first; locking again is a no-op for the same transaction.
        var payment = await db.LockOnlinePayment(groupId, ct);
        if (payment == null || payment.TrangThai != "PENDING")
            return [];
        var now = DateTime.UtcNow;
        var orders = await db.DonHang.Where(x => x.MaNhomDonHang == groupId && x.TrangThaiDonHang == "PENDING_PAYMENT" && x.TrangThaiThanhToan != "PAID").ToListAsync(ct);
        var orderIds = orders.Select(x => x.MaDonHang).ToArray();
        var allDetails = await db.ChiTietDonHang.Where(x => orderIds.Contains(x.MaDonHang)).OrderBy(x => x.MaLo).ToListAsync(ct);
        var detailsByOrder = allDetails.ToLookup(x => x.MaDonHang);
        var lots = await InventoryBatch.LoadTrackedLots(db, allDetails.Select(x => x.MaLo), ct);
        foreach (var order in orders)
        {
            foreach (var line in detailsByOrder[order.MaDonHang])
            {
                var lot = lots[line.MaLo];
                if (lot.SoLuongDaGiu < line.SoLuong)
                    continue;
                lot.SoLuongDaGiu -= line.SoLuong;
                lot.SoLuongTon += line.SoLuong;
                if (lot.TrangThai == "SOLD_OUT" && lot.HanSuDung > now)
                    lot.TrangThai = "ACTIVE";
            }
            if (order.LoaiNhanHang == "STORE_PICKUP")
            {
                var booked = await db.DonTuDenCuaHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == order.MaDonHang, ct);
                if (booked?.MaKhungGio is int slotId && booked.NgayNhan is DateOnly day)
                    await pickupSlots.Release(slotId, day, ct);
            }
            await vouchers.ReleaseOrder(order.MaDonHang, ct);
            if (order.LoaiNhanHang == "DELIVERY")
                await ShipmentOps.CancelForOrder(db, order.MaDonHang, "PAYMENT_FAILED", now, ct);
            db.LichSuDonHang.Add(new LichSuDonHang { MaDonHang = order.MaDonHang, TrangThaiCu = order.TrangThaiDonHang, TrangThaiMoi = "CANCELLED", NguoiThucHienLoai = actorLabel, NguoiThucHienId = actorId, GhiChu = note });
            order.TrangThaiDonHang = "CANCELLED";
            order.TrangThaiThanhToan = "FAILED";
            order.UpdatedAt = now;
        }
        payment.TrangThai = paymentStatus;
        // Whatever Create may still be in flight loses its lease: its token no longer matches, so its late answer is discarded.
        payment.KhoiTaoDen = null;
        payment.KhoiTaoToken = null;
        var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == groupId, ct);
        group.TrangThaiThanhToan = "FAILED";
        return orders;
    }

    // Sent by the caller after its transaction commits, so nobody is told about a cancellation that rolled back.
    public async Task NotifyUnpaidCancelled(IReadOnlyList<DonHang> orders, string lyDo, CancellationToken ct)
    {
        foreach (var order in orders)
        {
            var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == order.MaCuaHang).Select(s => s.MaNguoiBan).SingleAsync(ct);
            notifications.SendNotification(NotificationRouting.Buyer, order.MaNguoiMua, NotificationEvents.DonBiHuy, new { maDonHang = order.MaDonHang, lyDo });
            notifications.SendNotification(NotificationRouting.Seller, sellerId, NotificationEvents.DonBiHuy, new { maDonHang = order.MaDonHang, lyDo });
        }
    }

    private async Task HandleOneExpiredReservation(int id, DateTime now, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var order = await db.DonHang.SingleOrDefaultAsync(x => x.MaDonHang == id, ct);
        if (order == null || !UnfulfilledStatuses.Contains(order.TrangThaiDonHang))
            return; // already resolved (e.g. confirmed and shipped) by the time we got the lock
        var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == order.MaCuaHang).Select(s => s.MaNguoiBan).SingleAsync(ct);
        if (order.TrangThaiThanhToan == "UNPAID")
        {
            var old = order.TrangThaiDonHang;
            var details = await db.ChiTietDonHang.Where(x => x.MaDonHang == id).ToListAsync(ct);
            var lots = await InventoryBatch.LoadTrackedLots(db, details.Select(x => x.MaLo), ct);
            foreach (var line in details)
            {
                var lot = lots[line.MaLo];
                if (lot.SoLuongDaGiu < line.SoLuong)
                    continue;
                lot.SoLuongDaGiu -= line.SoLuong;
                lot.SoLuongTon += line.SoLuong;
            }
            if (order.LoaiNhanHang == "STORE_PICKUP")
            {
                var booked = await db.DonTuDenCuaHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == id, ct);
                if (booked?.MaKhungGio is int slotId && booked.NgayNhan is DateOnly day)
                    await pickupSlots.Release(slotId, day, ct);
            }
            order.TrangThaiDonHang = "CANCELLED";
            order.UpdatedAt = now;
            await vouchers.ReleaseOrder(order.MaDonHang, ct);
            if (order.LoaiNhanHang == "DELIVERY")
                await ShipmentOps.CancelForOrder(db, order.MaDonHang, "GOODS_EXPIRED", now, ct);
            db.LichSuDonHang.Add(new LichSuDonHang
            {
                MaDonHang = order.MaDonHang,
                TrangThaiCu = old,
                TrangThaiMoi = "CANCELLED",
                NguoiThucHienLoai = "SYSTEM",
                GhiChu = "Sản phẩm đã hết hạn sử dụng trước khi được xử lý; đơn tự động hủy."
            });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            var lyDo = "Sản phẩm trong đơn đã hết hạn sử dụng trước khi được xử lý.";
            notifications.SendNotification(NotificationRouting.Buyer, order.MaNguoiMua, NotificationEvents.DonBiHuy, new { maDonHang = order.MaDonHang, lyDo });
            notifications.SendNotification(NotificationRouting.Seller, sellerId, NotificationEvents.DonBiHuy, new { maDonHang = order.MaDonHang, lyDo });
            return;
        }
        // Already paid (MoMo): cancelling outright would strand the payment, so this needs the
        // staff-reviewed refund workflow instead of a silent auto-cancel. Just alert both sides once.
        var marker = $"\"maDonHang\":{order.MaDonHang},";
        var alreadyNotified = await db.ThongBao.AnyAsync(t => t.VaiTroNhan == NotificationRouting.Seller && t.MaNguoiNhan == sellerId &&
            t.Loai == NotificationEvents.DonHetHanCanXuLy && t.DuLieu != null && t.DuLieu.Contains(marker), ct);
        await tx.CommitAsync(ct);
        if (alreadyNotified)
            return;
        notifications.SendNotification(NotificationRouting.Buyer, order.MaNguoiMua, NotificationEvents.DonHetHanCanXuLy, new { maDonHang = order.MaDonHang });
        notifications.SendNotification(NotificationRouting.Seller, sellerId, NotificationEvents.DonHetHanCanXuLy, new { maDonHang = order.MaDonHang });
    }

    private async Task NotifySellerOfNewOrder(DonHang order, int quantity, CancellationToken ct)
    {
        var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == order.MaCuaHang).Select(s => s.MaNguoiBan).SingleAsync(ct);
        notifications.SendNotification(NotificationRouting.Seller, sellerId, NotificationEvents.DonHangMoi, new
        {
            maDonHang = order.MaDonHang,
            tenNguoiNhan = order.TenNguoiNhan,
            soMatHang = quantity,
            tongTien = order.TongTien,
        });
    }

    private async Task NotifyStatusChange(DonHang order, bool buyer, string trangThai, string? lyDo, CancellationToken ct)
    {
        if (buyer)
        {
            var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == order.MaCuaHang).Select(s => s.MaNguoiBan).SingleAsync(ct);
            notifications.SendNotification(NotificationRouting.Seller, sellerId, NotificationEvents.DonBiHuyBoiKhach, new { maDonHang = order.MaDonHang, lyDo });
            notifications.SendNotification(NotificationRouting.Buyer, order.MaNguoiMua, NotificationEvents.DonBiHuy, new { maDonHang = order.MaDonHang, lyDo });
            return;
        }
        var loai = trangThai switch
        {
            "CONFIRMED" => NotificationEvents.DonDaXacNhan,
            "PREPARING" => NotificationEvents.DonDangChuanBi,
            "READY_FOR_PICKUP" => NotificationEvents.DonSanSangNhan,
            "READY_FOR_DELIVERY" => NotificationEvents.DonSanSangGiao,
            "SHIPPING" => NotificationEvents.DonDangGiao,
            "COMPLETED" when order.LoaiNhanHang == "STORE_PICKUP" => NotificationEvents.DonGiaoThanhCong,
            "CANCELLED" => NotificationEvents.DonBiHuy,
            _ => null,
        };
        if (loai == null)
            return;
        notifications.SendNotification(NotificationRouting.Buyer, order.MaNguoiMua, loai, new { maDonHang = order.MaDonHang, lyDo });
    }

    public async Task<DonHang> ConfirmPickup(int id, int sellerId, PickupConfirmRequest r, CancellationToken ct)
    {
        var order = await db.DonHang.Where(x => x.MaDonHang == id && db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == sellerId))
            .SingleOrDefaultAsync(ct) ?? throw new ApiException(404, "Order not found.");
        Require(order.LoaiNhanHang == "STORE_PICKUP", "Order is not a store pickup.");
        var pickup = await db.DonTuDenCuaHang.SingleOrDefaultAsync(x => x.MaDonHang == id, ct) ?? throw new ApiException(404, "Pickup record not found.");
        Require(string.Equals(pickup.MaXacNhan, r.MaXacNhan.Trim(), StringComparison.OrdinalIgnoreCase), "Mã pickup không đúng. Vui lòng kiểm tra lại với khách hàng.", 409);
        return await ChangeOrder(id, sellerId, buyer: false, new StatusRequest("COMPLETED", "Đối soát mã pickup thành công"), ct, trustedCompletion: true);
    }

    // Called from the carrier's delivery webhook (ShippingController), never by a seller action —
    // this is the only way a DELIVERY order reaches COMPLETED, so payout requires actual proof of
    // delivery instead of a seller self-report. Silently no-ops if the order already moved on
    // (duplicate webhook delivery, or it was cancelled) or isn't a delivery order at all.
    public async Task CompleteFromDelivery(int orderId, CancellationToken ct)
    {
        var order = await db.DonHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == orderId, ct);
        if (order == null || order.LoaiNhanHang != "DELIVERY" || order.TrangThaiDonHang != "SHIPPING")
            return;
        var sellerId = await db.CuaHang.Where(s => s.MaCuaHang == order.MaCuaHang).Select(s => s.MaNguoiBan).SingleAsync(ct);
        await ChangeOrder(orderId, sellerId, buyer: false,
            new StatusRequest("COMPLETED", "Tự động hoàn tất khi đơn vị vận chuyển xác nhận đã giao."), ct,
            trustedCompletion: true, trustedCompletionActor: "CARRIER");
    }

    public async Task<object> Get(RequestActor actor, int page = 1, CancellationToken ct = default) => await Accessible(actor)
        .OrderByDescending(x => x.MaDonHang)
        .Skip((Math.Max(1, page) - 1) * 20)
        .Take(20)
        .Select(o => new
        {
            o.MaDonHang,
            o.MaNhomDonHang,
            o.MaCuaHang,
            o.LoaiNhanHang,
            o.TenNguoiNhan,
            o.SDTNguoiNhan,
            o.DiaChiNhan,
            o.TienHang,
            o.PhiVanChuyen,
            o.GiamPhiVanChuyen,
            o.GiamGia,
            o.TongTien,
            o.TrangThaiDonHang,
            o.TrangThaiThanhToan,
            o.NgayDatHang,
            o.GhiChu,
            storeName = db.CuaHang.Where(s => s.MaCuaHang == o.MaCuaHang).Select(s => s.TenCuaHang).FirstOrDefault(),
            storeAddress = db.CuaHang.Where(s => s.MaCuaHang == o.MaCuaHang).Select(s => s.DiaChi).FirstOrDefault(),
            itemCount = db.ChiTietDonHang.Count(c => c.MaDonHang == o.MaDonHang),
            previewImage = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang).Select(c => c.HinhAnhSnapshot).FirstOrDefault(),
            previewName = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang).Select(c => c.TenSanPhamSnapshot).FirstOrDefault(),
            previewItemId = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang).Select(c => (int?)c.MaChiTietDonHang).FirstOrDefault(),
            previewSoLuong = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang).Select(c => (int?)c.SoLuong).FirstOrDefault(),
            previewDonViTinh = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang).OrderBy(c => c.MaChiTietDonHang)
                .Select(c => db.LoSanPham.Where(l => l.MaLo == c.MaLo).Select(l => l.DonViTinh).FirstOrDefault())
                .FirstOrDefault(),
            previewDaDanhGia = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang)
                .OrderBy(c => c.MaChiTietDonHang)
                .Select(c => db.DanhGiaSanPham.Any(review =>
                    review.MaNguoiMua == o.MaNguoiMua &&
                    db.ChiTietDonHang.Any(prior => prior.MaDonHang == o.MaDonHang && review.MaChiTietDonHang == prior.MaChiTietDonHang &&
                        db.LoSanPham.Any(priorLot => prior.MaLo == priorLot.MaLo &&
                            db.LoSanPham.Any(lot => lot.MaLo == c.MaLo && lot.MaSanPham == priorLot.MaSanPham)))))
                .FirstOrDefault(),
            previewCoKhieuNaiDangXuLy = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang)
                .OrderBy(c => c.MaChiTietDonHang)
                .Select(c => db.KhieuNai.Any(x => x.MaChiTietDonHang == c.MaChiTietDonHang && x.TrangThai != "CLOSED" && x.TrangThai != "RESOLVED" && x.TrangThai != "REJECTED"))
                .FirstOrDefault(),
            previewDaCoKhieuNai = db.ChiTietDonHang.Where(c => c.MaDonHang == o.MaDonHang)
                .OrderBy(c => c.MaChiTietDonHang)
                .Select(c => db.KhieuNai.Any(x => x.MaChiTietDonHang == c.MaChiTietDonHang && !(x.TrangThai == "CLOSED" && x.LyDoDong == "WITHDRAWN"))
                    || db.KhieuNai.Count(x => x.MaChiTietDonHang == c.MaChiTietDonHang) >= StillGood.Api.V2.Domain.FeedbackRules.FilingLimit)
                .FirstOrDefault(),
            thoiGianNhanDuKien = db.DonTuDenCuaHang.Where(x => x.MaDonHang == o.MaDonHang).Select(x => (DateTime?)x.ThoiGianNhanDuKien).FirstOrDefault(),
            hanNhan = db.DonTuDenCuaHang.Where(x => x.MaDonHang == o.MaDonHang).Select(x => (DateTime?)x.HanNhan).FirstOrDefault(),
        })
        .AsNoTracking()
        .ToListAsync(ct);

    public async Task<object> Detail(RequestActor actor, int id, CancellationToken ct)
    {
        var order = await Accessible(actor).AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == id, ct) ?? throw new ApiException(404, "Order not found.");
        var store = await db.CuaHang.Where(x => x.MaCuaHang == order.MaCuaHang)
            .Select(x => new { x.TenCuaHang, x.DiaChi, x.Hotline, x.GioLamViec }).SingleOrDefaultAsync(ct);
        return new
        {
            order,
            storeName = store?.TenCuaHang,
            storeAddress = store?.DiaChi,
            storeHotline = store?.Hotline,
            storeGioLamViec = store?.GioLamViec,
            items = await (from line in db.ChiTietDonHang
                join lot in db.LoSanPham on line.MaLo equals lot.MaLo
                where line.MaDonHang == id
                select new {
                    line.MaChiTietDonHang, line.MaDonHang, line.MaLo, line.TenSanPhamSnapshot, line.HinhAnhSnapshot,
                    line.DonGia, line.SoLuong, line.ThanhTien, lot.MaSanPham, lot.MaLoCuaNguoiBan, lot.HanSuDung,
                    DaDanhGia = (from review in db.DanhGiaSanPham
                        join prior in db.ChiTietDonHang on review.MaChiTietDonHang equals prior.MaChiTietDonHang
                        join priorLot in db.LoSanPham on prior.MaLo equals priorLot.MaLo
                        where review.MaNguoiMua == order.MaNguoiMua && prior.MaDonHang == id && priorLot.MaSanPham == lot.MaSanPham
                        select review).Any(),
                    CoKhieuNaiDangXuLy = db.KhieuNai.Any(x => x.MaChiTietDonHang == line.MaChiTietDonHang && x.TrangThai != "CLOSED" && x.TrangThai != "RESOLVED" && x.TrangThai != "REJECTED"),
                    // A line has one live request at a time and any ending but a withdrawal is final, so only a withdrawn request (once) leaves room for a new one.
                    DaCoKhieuNai = db.KhieuNai.Any(x => x.MaChiTietDonHang == line.MaChiTietDonHang && !(x.TrangThai == "CLOSED" && x.LyDoDong == "WITHDRAWN"))
                        || db.KhieuNai.Count(x => x.MaChiTietDonHang == line.MaChiTietDonHang) >= StillGood.Api.V2.Domain.FeedbackRules.FilingLimit
                }).AsNoTracking().ToListAsync(ct),
            // Per product line: how long the buyer has to file, and what they may ask for. The server decides, from the shelf life at
            // receipt; the page only shows it. serverNow lets the page count down without trusting the buyer's clock.
            claims = await ClaimEvaluator.ForOrder(db, id, DateTime.UtcNow, ct),
            serverNow = DateTime.UtcNow,
            history = await db.LichSuDonHang.Where(x => x.MaDonHang == id).AsNoTracking().ToListAsync(ct),
            delivery = await db.DonGiaoTanNoi.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == id, ct),
            pickup = await db.DonTuDenCuaHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == id, ct)
        };
    }

    public sealed record ReorderItemEvaluation(
        int MaChiTietDonHang,
        int? MaSanPham,
        string TenSanPham,
        string? HinhAnh,
        decimal OldPrice,
        decimal? NewPrice,
        int RequestedQuantity,
        int AvailableQuantity,
        string Status, // AVAILABLE, ADJUSTED_QUANTITY, PRICE_CHANGED, OUT_OF_STOCK, UNAVAILABLE
        string StatusText,
        int? LotId,
        DateTime? HanSuDung
    );

    public sealed record ReorderEvaluationResult(
        int OrderId,
        bool CanReorder,
        bool HasChanges,
        int TotalItems,
        int AddedCount,
        int AdjustedCount,
        int UnavailableCount,
        List<ReorderItemEvaluation> Items
    );

    private async Task<ReorderEvaluationResult> EvaluateReorder(int buyerId, int orderId, CancellationToken ct)
    {
        var order = await db.DonHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaDonHang == orderId, ct)
            ?? throw new ApiException(404, "Không tìm thấy đơn hàng.");
        if (order.MaNguoiMua != buyerId)
            throw new ApiException(403, "Bạn không có quyền truy cập đơn hàng này.");
        if (order.TrangThaiDonHang != "COMPLETED" && order.TrangThaiDonHang != "CANCELLED")
            throw new ApiException(400, "Chỉ có thể mua lại đơn hàng đã hoàn thành hoặc đã hủy.");

        var now = DateTime.UtcNow;
        var orderItems = await (from line in db.ChiTietDonHang
                                join lot in db.LoSanPham on line.MaLo equals lot.MaLo into lots
                                from lot in lots.DefaultIfEmpty()
                                where line.MaDonHang == orderId
                                select new
                                {
                                    line.MaChiTietDonHang,
                                    line.MaLo,
                                    line.TenSanPhamSnapshot,
                                    line.HinhAnhSnapshot,
                                    line.DonGia,
                                    line.SoLuong,
                                    line.ThanhTien,
                                    MaSanPham = (int?)lot.MaSanPham
                                }).AsNoTracking().ToListAsync(ct);

        var productIds = orderItems.Where(x => x.MaSanPham.HasValue).Select(x => x.MaSanPham!.Value).Distinct().ToList();
        var products = await db.SanPham.AsNoTracking().Where(p => productIds.Contains(p.MaSanPham)).ToDictionaryAsync(p => p.MaSanPham, ct);
        var storeIds = products.Values.Select(p => p.MaCuaHang).Distinct().ToList();

        var activeStores = await (from s in db.CuaHang
                                  join sel in db.NguoiBan on s.MaNguoiBan equals sel.MaNguoiBan
                                  where storeIds.Contains(s.MaCuaHang)
                                      && s.TrangThaiHoatDong == "ACTIVE" && s.TrangThaiXetDuyet == "APPROVED"
                                      && sel.TrangThaiTaiKhoan == "ACTIVE" && sel.TrangThaiXetDuyet == "APPROVED"
                                  select s.MaCuaHang).Distinct().ToListAsync(ct);
        var activeStoreSet = activeStores.ToHashSet();

        var candidateLots = await db.LoSanPham.AsNoTracking()
            .Where(x => productIds.Contains(x.MaSanPham)
                && x.TrangThai == "ACTIVE"
                && x.HanSuDung > now
                && x.NgayNhap <= now
                && (x.SoLuongTon - x.SoLuongDaGiu) > 0
                && (!x.LaGiaiCuuTrongNgay || x.ThoiGianGiaiCuuKetThuc > now))
            .ToListAsync(ct);

        var evaluatedItems = new List<ReorderItemEvaluation>();
        int addedCount = 0;
        int adjustedCount = 0;
        int unavailableCount = 0;
        bool hasChanges = false;

        foreach (var item in orderItems)
        {
            var p = item.MaSanPham.HasValue && products.TryGetValue(item.MaSanPham.Value, out var prod) ? prod : null;
            if (p == null || p.TrangThai != "ACTIVE" || !activeStoreSet.Contains(p.MaCuaHang))
            {
                unavailableCount++;
                hasChanges = true;
                evaluatedItems.Add(new ReorderItemEvaluation(
                    item.MaChiTietDonHang,
                    item.MaSanPham,
                    item.TenSanPhamSnapshot ?? "Sản phẩm",
                    item.HinhAnhSnapshot,
                    item.DonGia,
                    null,
                    item.SoLuong,
                    0,
                    "UNAVAILABLE",
                    p == null || p.TrangThai != "ACTIVE" ? "Sản phẩm đã ngừng kinh doanh" : "Cửa hàng tạm ngừng hoạt động",
                    null,
                    null
                ));
                continue;
            }

            var lotsForProduct = candidateLots
                .Where(x => x.MaSanPham == p.MaSanPham && Pricing.Sellable(x, now))
                .ToList();

            if (lotsForProduct.Count == 0)
            {
                unavailableCount++;
                hasChanges = true;
                evaluatedItems.Add(new ReorderItemEvaluation(
                    item.MaChiTietDonHang,
                    p.MaSanPham,
                    p.TenSanPham,
                    p.HinhAnh ?? item.HinhAnhSnapshot,
                    item.DonGia,
                    null,
                    item.SoLuong,
                    0,
                    "OUT_OF_STOCK",
                    "Đã hết hàng hoặc hết hạn",
                    null,
                    null
                ));
                continue;
            }

            var bestLot = lotsForProduct.FirstOrDefault(l => l.MaLo == item.MaLo)
                ?? lotsForProduct.OrderBy(l => l.HanSuDung).ThenBy(l => Pricing.Calculate(p, l, now).GiaBan).First();

            int availableStock = Math.Max(0, bestLot.SoLuongTon - bestLot.SoLuongDaGiu);
            if (availableStock <= 0)
            {
                unavailableCount++;
                hasChanges = true;
                evaluatedItems.Add(new ReorderItemEvaluation(
                    item.MaChiTietDonHang,
                    p.MaSanPham,
                    p.TenSanPham,
                    bestLot.HinhAnh ?? p.HinhAnh ?? item.HinhAnhSnapshot,
                    item.DonGia,
                    null,
                    item.SoLuong,
                    0,
                    "OUT_OF_STOCK",
                    "Lô hàng không còn tồn khả dụng",
                    null,
                    null
                ));
                continue;
            }

            var calc = Pricing.Calculate(p, bestLot, now);
            decimal currentPrice = calc.GiaBan;
            bool priceChanged = currentPrice != item.DonGia;
            int actualQty = Math.Min(item.SoLuong, availableStock);
            bool qtyAdjusted = actualQty < item.SoLuong;

            if (qtyAdjusted) adjustedCount++;
            if (priceChanged || qtyAdjusted) hasChanges = true;
            addedCount++;

            string status = qtyAdjusted ? "ADJUSTED_QUANTITY" : (priceChanged ? "PRICE_CHANGED" : "AVAILABLE");
            string statusText = qtyAdjusted
                ? $"Chỉ còn {actualQty} chiếc. Đã điều chỉnh số lượng từ {item.SoLuong} xuống {actualQty}."
                : (priceChanged ? $"Giá đã thay đổi từ {item.DonGia:N0} đ thành {currentPrice:N0} đ." : "Sẵn sàng mua lại");

            evaluatedItems.Add(new ReorderItemEvaluation(
                item.MaChiTietDonHang,
                p.MaSanPham,
                p.TenSanPham,
                bestLot.HinhAnh ?? p.HinhAnh ?? item.HinhAnhSnapshot,
                item.DonGia,
                currentPrice,
                item.SoLuong,
                actualQty,
                status,
                statusText,
                bestLot.MaLo,
                bestLot.HanSuDung
            ));
        }

        return new ReorderEvaluationResult(
            orderId,
            addedCount > 0,
            hasChanges,
            orderItems.Count,
            addedCount,
            adjustedCount,
            unavailableCount,
            evaluatedItems
        );
    }

    public async Task<object> ReorderPreview(int buyerId, int orderId, CancellationToken ct) =>
        await EvaluateReorder(buyerId, orderId, ct);

    public async Task<object> Reorder(int buyerId, int orderId, CancellationToken ct)
    {
        var preview = await EvaluateReorder(buyerId, orderId, ct);
        if (!preview.CanReorder)
        {
            throw new ApiException(400, "Các sản phẩm trong đơn này hiện không còn hàng hoặc không thể mua lại.");
        }

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var cart = await db.GioHang.SingleOrDefaultAsync(x => x.MaNguoiMua == buyerId, ct);
        if (cart == null)
        {
            cart = new GioHang { MaNguoiMua = buyerId };
            db.GioHang.Add(cart);
            await db.SaveChangesAsync(ct);
        }

        var now = DateTime.UtcNow;
        var existingItems = await db.ChiTietGioHang.Where(x => x.MaGioHang == cart.MaGioHang).ToListAsync(ct);
        int successAdded = 0;

        foreach (var item in preview.Items)
        {
            if (!item.LotId.HasValue || item.AvailableQuantity <= 0)
                continue;

            var lot = await db.LoSanPham.SingleOrDefaultAsync(x => x.MaLo == item.LotId.Value, ct);
            if (lot == null) continue;
            var p = await db.SanPham.SingleOrDefaultAsync(x => x.MaSanPham == lot.MaSanPham, ct);
            if (p == null) continue;

            await availability.CheckSellable(lot, p, item.AvailableQuantity, now, ct);

            var cartLine = existingItems.FirstOrDefault(x => x.MaLo == item.LotId.Value);
            if (cartLine == null)
            {
                cartLine = new ChiTietGioHang { MaGioHang = cart.MaGioHang, MaLo = item.LotId.Value };
                db.ChiTietGioHang.Add(cartLine);
            }
            cartLine.SoLuong = item.AvailableQuantity;
            cartLine.DonGiaTaiThoiDiemThem = Pricing.Calculate(p, lot, now).GiaBan;
            cartLine.UpdatedAt = now;
            successAdded++;
        }

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new
        {
            success = true,
            message = $"Đã thêm {successAdded} sản phẩm vào giỏ hàng.",
            preview
        };
    }


}

