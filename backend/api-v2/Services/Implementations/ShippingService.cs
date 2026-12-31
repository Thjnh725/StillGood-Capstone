using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.Services.Notifications;
namespace StillGood.Api.V2.Services.Implementations;

public sealed partial class ShippingService(V2DbContext db, IConfiguration configuration, IShippingCarrierClient carrier, INotificationService notifications,
    FulfillmentPolicyCatalog? safetyPolicies = null) : IShippingService
{
    public object Methods() => new[]
    {
        new { Code = "EXPRESS", Name = "Hỏa tốc", Enabled = configuration.GetValue<bool>("Shipping:Express:Enabled") },
        new { Code = "STANDARD", Name = "Tiêu chuẩn", Enabled = configuration.GetValue<bool>("Shipping:Standard:Enabled") }
    };

    public async Task<object> Carriers(RequestActor actor, CancellationToken ct) => await db.DonViVanChuyen.Where(x => x.TrangThai == "ACTIVE").AsNoTracking().ToListAsync(ct);

    // Admin sees every carrier (including INACTIVE) to manage region/cost/priority.
    public async Task<object> AdminCarriers(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được quản lý đơn vị vận chuyển.", 403);
        return await db.DonViVanChuyen.OrderBy(x => x.MaDVVC).AsNoTracking().ToListAsync(ct);
    }

    public async Task<DonViVanChuyen> CreateCarrier(RequestActor actor, CarrierRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được quản lý đơn vị vận chuyển.", 403);
        Guard.Require(!await db.DonViVanChuyen.AnyAsync(x => x.MaDonVi == r.MaDonVi, ct), "Mã đơn vị đã tồn tại.", 409);
        var carrier = new DonViVanChuyen
        {
            MaDonVi = r.MaDonVi, TenDVVC = r.TenDVVC, LaDonViNoiBo = r.LaDonViNoiBo, TyLeGiaoThanhCong = r.TyLeGiaoThanhCong,
            TrangThai = r.TrangThai, KhuVucPhucVu = r.KhuVucPhucVu, CuocCoBan = r.CuocCoBan, UuTien = r.UuTien
        };
        db.DonViVanChuyen.Add(carrier);
        await db.SaveChangesAsync(ct);
        return carrier;
    }

    public async Task<DonViVanChuyen> UpdateCarrier(RequestActor actor, int id, CarrierRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được quản lý đơn vị vận chuyển.", 403);
        var carrier = await db.DonViVanChuyen.SingleOrDefaultAsync(x => x.MaDVVC == id, ct) ?? throw new ApiException(404, "Carrier not found.");
        Guard.Require(!await db.DonViVanChuyen.AnyAsync(x => x.MaDonVi == r.MaDonVi && x.MaDVVC != id, ct), "Mã đơn vị đã tồn tại.", 409);
        carrier.MaDonVi = r.MaDonVi; carrier.TenDVVC = r.TenDVVC; carrier.LaDonViNoiBo = r.LaDonViNoiBo; carrier.TyLeGiaoThanhCong = r.TyLeGiaoThanhCong;
        carrier.TrangThai = r.TrangThai; carrier.KhuVucPhucVu = r.KhuVucPhucVu; carrier.CuocCoBan = r.CuocCoBan; carrier.UuTien = r.UuTien;
        await db.SaveChangesAsync(ct);
        return carrier;
    }

    public async Task<object> Tracking(RequestActor actor, int id, CancellationToken ct)
    {
        var user = actor.Id;
        Guard.Require(await db.DonHang.AnyAsync(x => x.MaDonHang == id && (actor.IsInRole("Admin") || actor.IsInRole("Staff") || actor.IsInRole("Buyer") && x.MaNguoiMua == user || actor.IsInRole("Seller") && db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == user)), ct), "Order not found.", 404);
        // Only what a buyer, a shop or an admin may see: no actor ids, event ids or reason codes.
        return await db.LichSuVanChuyen.Where(x => x.MaDonHang == id).OrderBy(x => x.ThoiGian).AsNoTracking()
            .Select(x => new { x.MaLichSuVanChuyen, x.MaDonHang, x.TrangThai, x.ViTri, x.KinhDo, x.ViDo, x.GhiChu, x.ThoiGian }).ToListAsync(ct);
    }

    public async Task<ShippingFeeResponse> CalculateFee(RequestActor actor, ShippingFeeRequest r, CancellationToken ct)
    {
        var store = await db.CuaHang.SingleOrDefaultAsync(x => x.MaCuaHang == r.MaCuaHang, ct) ?? throw new ApiException(404, "Store not found.");
        var address = await db.DiaChiNguoiMua.SingleOrDefaultAsync(x => x.MaDiaChi == r.MaDiaChi && x.MaNguoiMua == actor.Id && x.TrangThai == "ACTIVE", ct) ?? throw new ApiException(404, "Delivery address must belong to buyer.");
        var distance = StillGood.Api.V2.Domain.ShippingPricing.DistanceKm(store.ViDo, store.KinhDo, address.ViDo, address.KinhDo);
        Require(r.LoaiDichVu != "EXPRESS" || StillGood.Api.V2.Domain.Shipping.ShippingArea.CanExpress(store.DiaChi, address.DiaChi), "Hỏa tốc chỉ hỗ trợ giao trong cùng tỉnh/thành phố với cửa hàng. Vui lòng chọn giao tiêu chuẩn.");
        var fee = StillGood.Api.V2.Domain.ShippingPricing.Fee(r.LoaiDichVu, distance, r.TrongLuongGram);
        var eta = StillGood.Api.V2.Domain.Shipping.ShippingEtaCalculator.Estimate(r.LoaiDichVu, distance, DateTime.UtcNow);
        return new ShippingFeeResponse(fee, distance, r.LoaiDichVu, DateTime.SpecifyKind(eta.From, DateTimeKind.Utc), DateTime.SpecifyKind(eta.To, DateTimeKind.Utc));
    }

    public async Task<DonGiaoTanNoi> CreateShipment(RequestActor actor, ShipmentRequest r, CancellationToken ct)
    {
        var order = await db.DonHang.SingleOrDefaultAsync(x => x.MaDonHang == r.MaDonHang && db.CuaHang.Any(s => s.MaCuaHang == x.MaCuaHang && s.MaNguoiBan == actor.Id), ct) ?? throw new ApiException(404, "Order not found.");
        Require(order.LoaiNhanHang == "DELIVERY", "Order is not a delivery order.");
        var delivery = await db.DonGiaoTanNoi.SingleAsync(x => x.MaDonHang == r.MaDonHang, ct);
        Require(delivery.TrangThaiVanChuyen == "WAITING_ASSIGNMENT", "Shipment already assigned.", 409);
        if (delivery.PhienBanQuyTrinh == 2)
            return await ChooseCarrierOnce(delivery.MaDonHang, r.MaDVVC, ct);
        var carrierId = r.MaDVVC ?? delivery.MaDVVC;
        Require(carrierId.HasValue, "Chọn đơn vị vận chuyển.");
        Require(await db.DonViVanChuyen.AnyAsync(x => x.MaDVVC == carrierId && x.TrangThai == "ACTIVE", ct), "Invalid carrier.");
        await AssignCore(order, delivery, carrierId.Value, r.TrongLuongGram, r.ChieuDaiCm, r.ChieuRongCm, r.ChieuCaoCm, "Đã tạo vận đơn", ct);
        return delivery;
    }

    // Workflow v2: the system picked the carrier at checkout and the fee is already fixed, so the seller may only
    // fill the gap when NO carrier was found, and only once. The decision is made by one conditional UPDATE on the
    // database row (carrier still empty, shipment still waiting), so two simultaneous requests can never both win and
    // nothing the client says about "already assigned" is trusted. Weight and size stay as fixed at checkout and no
    // money, history row or tracking code is touched. Re-sending the carrier that is already set changes nothing.
    // Reassigning a carrier is deliberately not available here.
    private async Task<DonGiaoTanNoi> ChooseCarrierOnce(int orderId, int? requested, CancellationToken ct)
    {
        var stored = await db.DonGiaoTanNoi.AsNoTracking().SingleAsync(x => x.MaDonHang == orderId, ct);
        if (stored.MaDVVC != null)
        {
            Guard.Require(requested == null || requested == stored.MaDVVC, "Đơn vị vận chuyển đã được gán. Người bán không thể thay đổi đơn vị vận chuyển.", 409, "CARRIER_ALREADY_ASSIGNED");
            return stored;
        }
        Guard.Require(requested.HasValue, "Chọn đơn vị vận chuyển.", 400, "CARRIER_REQUIRED");
        Guard.Require(await db.DonViVanChuyen.AnyAsync(x => x.MaDVVC == requested && x.TrangThai == "ACTIVE", ct), "Đơn vị vận chuyển không hợp lệ.", 400, "INVALID_CARRIER");
        var won = await db.DonGiaoTanNoi
            .Where(x => x.MaDonHang == orderId && x.PhienBanQuyTrinh == 2 && x.MaDVVC == null && x.TrangThaiVanChuyen == ShipmentStatus.WaitingAssignment)
            .ExecuteUpdateAsync(u => u.SetProperty(x => x.MaDVVC, requested), ct);
        var now = await db.DonGiaoTanNoi.AsNoTracking().SingleAsync(x => x.MaDonHang == orderId, ct);
        if (won == 1 || now.MaDVVC == requested)
            return now;      // we set it, or a concurrent identical request already did
        throw new ApiException(409, "Đơn vị vận chuyển đã được gán. Người bán không thể thay đổi đơn vị vận chuyển.", "CARRIER_ALREADY_ASSIGNED");
    }

    public async Task AutoAssignCarrier(DonHang order, DonGiaoTanNoi delivery, int weightGrams, int? preferredCarrierId, CancellationToken ct)
    {
        // Selection order per DELIVERY_WORKFLOW.md §3.2: region match first,
        // then manual priority, then lowest base cost, then best delivery
        // success rate, then id. Leaves the shipment WAITING_ASSIGNMENT if no
        // carrier is active yet, so the seller's manual form still works as a
        // fallback. The active-carrier list is a handful of seeded rows, so
        // ranking in memory is simpler than expressing the region-substring
        // match as translatable LINQ-to-SQL.
        var carrierId = await PickCarrier(order, preferredCarrierId, ct);
        if (carrierId == null) return;
        await AssignCore(order, delivery, carrierId.Value, weightGrams, null, null, null, "Hệ thống tự động gán vận đơn", ct);
    }

    // Region match first, then manual priority, lowest base cost, best success rate, id.
    private static bool CarrierServes(DonViVanChuyen carrier, string address) =>
        string.IsNullOrWhiteSpace(carrier.KhuVucPhucVu) || carrier.KhuVucPhucVu
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(region => address.Contains(region, StringComparison.OrdinalIgnoreCase));

    private async Task<int?> PickCarrier(DonHang order, int? preferredCarrierId, CancellationToken ct)
    {
        var carrierId = preferredCarrierId;
        if (carrierId == null)
        {
            var carriers = await db.DonViVanChuyen.Where(x => x.TrangThai == "ACTIVE").AsNoTracking().ToListAsync(ct);
            var address = order.DiaChiNhan ?? "";
            carrierId = carriers
                .OrderByDescending(c => CarrierServes(c, address))
                .ThenBy(x => x.UuTien)
                .ThenBy(x => x.CuocCoBan ?? decimal.MaxValue)
                .ThenByDescending(x => x.TyLeGiaoThanhCong)
                .ThenBy(x => x.MaDVVC)
                .Select(x => (int?)x.MaDVVC)
                .FirstOrDefault();
        }
        return carrierId;
    }

    // Workflow version 2 at checkout: everything money-related is SNAPSHOTTED here, inside the checkout transaction, and
    // no call to any carrier is made. The fee is added to the order and the payment group before the payment row is
    // created, so MoMo and COD both charge exactly the same figure. The carrier hears about the parcel only after the
    // seller marks the goods ready (outbox).
    public async Task PrepareShipment(DonHang order, DonGiaoTanNoi delivery, int weightGrams, int? preferredCarrierId, CancellationToken ct)
    {
        var store = await db.CuaHang.AsNoTracking().SingleAsync(x => x.MaCuaHang == order.MaCuaHang, ct);
        Require(delivery.LoaiDichVu != "EXPRESS" || StillGood.Api.V2.Domain.Shipping.ShippingArea.CanExpress(store.DiaChi, order.DiaChiNhan), "Hỏa tốc chỉ hỗ trợ giao trong cùng tỉnh/thành phố với cửa hàng. Vui lòng chọn giao tiêu chuẩn.");
        var distance = StillGood.Api.V2.Domain.ShippingPricing.DistanceKm(store.ViDo, store.KinhDo, order.ViDoNhan, order.KinhDoNhan);
        var fee = StillGood.Api.V2.Domain.ShippingPricing.Fee(delivery.LoaiDichVu, distance, weightGrams);
        var now = DateTime.UtcNow;
        delivery.PhienBanQuyTrinh = 2;
        delivery.MaDVVC = await PickCarrier(order, preferredCarrierId, ct);
        delivery.MaVanDon = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8));
        delivery.TrongLuongGram = weightGrams;
        delivery.PhiVanChuyen = fee;
        delivery.TrangThaiVanChuyen = ShipmentStatus.WaitingAssignment;
        delivery.ThoiGianLayDuKien = now.AddHours(4);
        // Authoritative ETA snapshot (upper bound of the quoted window); never recomputed afterwards.
        delivery.ThoiGianGiaoDuKien = StillGood.Api.V2.Domain.Shipping.ShippingEtaCalculator.Estimate(delivery.LoaiDichVu, distance, now).To;
        order.PhiVanChuyen = fee;
        order.TongTien += fee;
        if (delivery.SoTienCOD > 0)
            delivery.SoTienCOD = order.TongTien;       // COD collects the whole order including the shipping fee
        var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == order.MaNhomDonHang, ct);
        group.TongPhiVanChuyen += fee;
        group.TongThanhToan += fee;
        db.LichSuVanChuyen.Add(new LichSuVanChuyen
        {
            MaDonHang = order.MaDonHang, TrangThai = ShipmentStatus.WaitingAssignment, ThoiGian = now, LoaiNguoiThucHien = "SYSTEM",
            GhiChu = $"Tạo vận đơn {delivery.MaVanDon}, phí vận chuyển {fee:N0}đ.",
        });
    }

    private async Task AssignCore(DonHang order, DonGiaoTanNoi delivery, int carrierId, int weightGrams, decimal? lengthCm, decimal? widthCm, decimal? heightCm, string historyNote, CancellationToken ct)
    {
        var store = await db.CuaHang.SingleAsync(x => x.MaCuaHang == order.MaCuaHang, ct);
        Require(delivery.LoaiDichVu != "EXPRESS" || StillGood.Api.V2.Domain.Shipping.ShippingArea.CanExpress(store.DiaChi, order.DiaChiNhan), "Hỏa tốc chỉ hỗ trợ giao trong cùng tỉnh/thành phố với cửa hàng. Vui lòng chọn giao tiêu chuẩn.");
        var distance = StillGood.Api.V2.Domain.ShippingPricing.DistanceKm(store.ViDo, store.KinhDo, order.ViDoNhan, order.KinhDoNhan);
        var now = DateTime.UtcNow;
        delivery.MaDVVC = carrierId;
        delivery.MaVanDon = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8));
        delivery.TrongLuongGram = weightGrams;
        delivery.ChieuDaiCm = lengthCm;
        delivery.ChieuRongCm = widthCm;
        delivery.ChieuCaoCm = heightCm;
        delivery.PhiVanChuyen = StillGood.Api.V2.Domain.ShippingPricing.Fee(delivery.LoaiDichVu, distance, weightGrams);
        delivery.TrangThaiVanChuyen = ShipmentStatus.Assigned;
        delivery.ThoiGianLayDuKien = now.AddHours(4);
        delivery.ThoiGianGiaoDuKien ??= StillGood.Api.V2.Domain.Shipping.ShippingEtaCalculator.Estimate(delivery.LoaiDichVu, distance, now).To;
        // The fee is only known now, so it's billed here. A payment row may not
        // exist yet (checkout still finalizing it, the common case) or may
        // already be CASH (fine to adjust its COD figure any time before
        // delivery) — either way it's safe. A settled MOMO amount is never
        // touched after the fact, since that's what the gateway actually captured.
        if (delivery.PhiVanChuyen > 0)
        {
            var payment = await db.GiaoDichThanhToan.SingleOrDefaultAsync(x => x.MaNhomDonHang == order.MaNhomDonHang, ct);
            if (payment == null || payment.PhuongThuc == "CASH")
            {
                order.PhiVanChuyen = delivery.PhiVanChuyen;
                order.TongTien += delivery.PhiVanChuyen;
                if (delivery.SoTienCOD > 0)
                    delivery.SoTienCOD += delivery.PhiVanChuyen;
                var group = await db.NhomDonHang.SingleAsync(x => x.MaNhomDonHang == order.MaNhomDonHang, ct);
                group.TongPhiVanChuyen += delivery.PhiVanChuyen;
                group.TongThanhToan += delivery.PhiVanChuyen;
            }
        }
        db.LichSuVanChuyen.Add(new LichSuVanChuyen { MaDonHang = order.MaDonHang, TrangThai = ShipmentStatus.Assigned, GhiChu = $"{historyNote} {delivery.MaVanDon}", ThoiGian = now });
        await db.SaveChangesAsync(ct);
        var webhookUrl = configuration["Shipping:WebhookUrl"];
        var secret = configuration["Shipping:WebhookSecret"];
        if (!string.IsNullOrWhiteSpace(webhookUrl) && !string.IsNullOrWhiteSpace(secret))
        {
            var items = await db.ChiTietDonHang.Where(x => x.MaDonHang == order.MaDonHang).Select(x => new { x.TenSanPhamSnapshot, x.SoLuong }).ToListAsync(ct);
            var moTaHang = items.Count == 1
                ? $"{items[0].TenSanPhamSnapshot} (x{items[0].SoLuong})"
                : $"{items[0].TenSanPhamSnapshot} và {items.Count - 1} sản phẩm khác";
            await carrier.Register(new CarrierShipmentRequest(delivery.MaVanDon!, store.ViDo, store.KinhDo, order.ViDoNhan, order.KinhDoNhan, webhookUrl, secret,
                store.TenCuaHang, order.TenNguoiNhan, order.SDTNguoiNhan, order.DiaChiNhan, moTaHang, delivery.SoTienCOD, delivery.LoaiDichVu), ct);
        }
    }

    public async Task<int> Webhook(ShippingWebhookRequest r, CancellationToken ct)
    {
        var expected = configuration["Shipping:WebhookSecret"];
        Require(!string.IsNullOrEmpty(expected) && System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
            System.Text.Encoding.UTF8.GetBytes(r.Secret), System.Text.Encoding.UTF8.GetBytes(expected)), "Invalid webhook secret.", 401);
        var delivery = await db.DonGiaoTanNoi.SingleOrDefaultAsync(x => x.MaVanDon == r.MaVanDon, ct) ?? throw new ApiException(404, "Shipment not found.");
        // This door belongs to shipments created before the shipper workflow. A version-2 shipment is moved only by
        // ShippingWorkflowService, never by a bare status message.
        Require(delivery.PhienBanQuyTrinh == 1, "Vận đơn này dùng quy trình mới, không nhận cập nhật theo kiểu cũ.", 409, "WORKFLOW_V2");
        var status = LegacyShipmentFlow.Canonical(r.TrangThai);
        if (status == delivery.TrangThaiVanChuyen && status != ShipmentStatus.DeliveryFailed)
            return delivery.MaDonHang;          // the same message again: nothing to do, nothing duplicated
        Require(LegacyShipmentFlow.IsAllowed(delivery.TrangThaiVanChuyen, status), $"Không thể chuyển vận đơn từ {delivery.TrangThaiVanChuyen} sang {status}.", 409, "ILLEGAL_TRANSITION");
        var now = DateTime.UtcNow;
        var from = delivery.TrangThaiVanChuyen;
        delivery.TrangThaiVanChuyen = status;
        if (status == "PICKED_UP") delivery.ThoiGianLayThucTe = now;
        if (status == "DELIVERED") delivery.ThoiGianGiaoThucTe = now;
        if (status == ShipmentStatus.DeliveryFailed)
        {
            delivery.SoLanGiao++;
            delivery.LyDoGiaoThatBai = r.GhiChu;
        }
        db.LichSuVanChuyen.Add(new LichSuVanChuyen { MaDonHang = delivery.MaDonHang, TrangThai = status, TrangThaiCu = from, ViTri = r.ViTri, ViDo = r.ViDo, KinhDo = r.KinhDo, GhiChu = r.GhiChu, ThoiGian = now, LoaiNguoiThucHien = "CARRIER" });
        await db.SaveChangesAsync(ct);
        var buyerId = await db.DonHang.Where(x => x.MaDonHang == delivery.MaDonHang).Select(x => x.MaNguoiMua).SingleAsync(ct);
        var loai = status switch
        {
            "PICKED_UP" or "IN_TRANSIT" => NotificationEvents.DonDangGiao,
            "DELIVERED" => NotificationEvents.DonGiaoThanhCong,
            ShipmentStatus.DeliveryFailed => NotificationEvents.DonGiaoThatBai,
            _ => null,
        };
        if (loai != null)
            notifications.SendNotification(NotificationRouting.Buyer, buyerId, loai, new { maDonHang = delivery.MaDonHang, lyDo = r.GhiChu });
        return delivery.MaDonHang;
    }

}
