using Microsoft.EntityFrameworkCore;
using StillGood.Api.V2.Domain.Shipping;
using StillGood.Api.V2.DTOs.Shipping;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class ShipperPortalService(V2DbContext db, IConfiguration configuration) : IShipperPortalService
{
    private static readonly string[] WorkStatuses = ["AVAILABLE", "BUSY", "OFFLINE"];
    private static readonly string[] OpenStatuses =
    [
        ShipmentStatus.Assigned, ShipmentStatus.PickedUp, ShipmentStatus.InTransit, ShipmentStatus.OutForDelivery,
        ShipmentStatus.DeliveryFailed, ShipmentStatus.Rescheduled, ShipmentStatus.Returning,
    ];

    private async Task<NguoiGiaoHang> Self(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Shipper", "Chỉ shipper được dùng chức năng này.", 403);
        return await db.NguoiGiaoHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaShipper == actor.Id && x.TrangThaiTaiKhoan == "ACTIVE", ct)
            ?? throw new ApiException(403, "Tài khoản shipper không hoạt động.", "SHIPPER_DISABLED");
    }

    public async Task<object> Me(RequestActor actor, CancellationToken ct)
    {
        var s = await Self(actor, ct);
        var active = await db.DonGiaoTanNoi.CountAsync(x => x.MaShipper == s.MaShipper && OpenStatuses.Contains(x.TrangThaiVanChuyen), ct);
        var carrier = await db.DonViVanChuyen.AsNoTracking().Where(x => x.MaDVVC == s.MaDVVC).Select(x => x.TenDVVC).SingleOrDefaultAsync(ct);
        return new
        {
            s.MaShipper, s.HoTen, s.SDT, s.MaDVVC, tenDVVC = carrier, s.TrangThaiLamViec, laDieuPhoi = s.LaDieuPhoi,
            dangPhuTrach = active, toiDa = Math.Max(1, configuration.GetValue("Shipping:MaxActiveShipmentsPerShipper", 5)),
        };
    }

    public async Task<object> SetWorkStatus(RequestActor actor, string status, CancellationToken ct)
    {
        Guard.Require(WorkStatuses.Contains(status), "Trạng thái làm việc không hợp lệ.", 400);
        await Self(actor, ct);
        var s = await db.NguoiGiaoHang.SingleAsync(x => x.MaShipper == actor.Id, ct);
        s.TrangThaiLamViec = status;
        await db.SaveChangesAsync(ct);
        return await Me(actor, ct);
    }

    // The six tabs of the portal. "pickup" shows the carrier's open pool and what this shipper already accepted.
    public async Task<object> List(RequestActor actor, string tab, CancellationToken ct)
    {
        var s = await Self(actor, ct);
        var q = db.DonGiaoTanNoi.AsNoTracking().Where(d => d.PhienBanQuyTrinh == 2 && d.MaDVVC == s.MaDVVC);
        q = tab switch
        {
            "pickup" => q.Where(d => d.TrangThaiVanChuyen == ShipmentStatus.ReadyForPickup || d.MaShipper == s.MaShipper && d.TrangThaiVanChuyen == ShipmentStatus.Assigned),
            "transit" => q.Where(d => d.MaShipper == s.MaShipper && (d.TrangThaiVanChuyen == ShipmentStatus.PickedUp || d.TrangThaiVanChuyen == ShipmentStatus.InTransit)),
            "delivering" => q.Where(d => d.MaShipper == s.MaShipper && d.TrangThaiVanChuyen == ShipmentStatus.OutForDelivery),
            "redeliver" => q.Where(d => d.MaShipper == s.MaShipper && (d.TrangThaiVanChuyen == ShipmentStatus.DeliveryFailed || d.TrangThaiVanChuyen == ShipmentStatus.Rescheduled)),
            "return" => q.Where(d => d.MaShipper == s.MaShipper && d.TrangThaiVanChuyen == ShipmentStatus.Returning),
            "done" => q.Where(d => d.MaShipper == s.MaShipper && (d.TrangThaiVanChuyen == ShipmentStatus.Delivered || d.TrangThaiVanChuyen == ShipmentStatus.Returned)),
            _ => throw new ApiException(400, "Tab không hợp lệ.", "INVALID_TAB"),
        };
        var rows = await (from d in q
                          join o in db.DonHang.AsNoTracking() on d.MaDonHang equals o.MaDonHang
                          join c in db.CuaHang.AsNoTracking() on o.MaCuaHang equals c.MaCuaHang
                          orderby d.ThoiGianSanSang descending, d.MaDonHang descending
                          select new
                          {
                              d.MaDonHang, d.MaVanDon, trangThai = d.TrangThaiVanChuyen, d.LoaiDichVu, d.SoLanGiao, d.SoTienCOD, d.DaThuCOD,
                              d.ThoiGianGiaoDuKien, d.ThoiGianHenGiaoLai, d.LyDoGiaoThatBai,
                              mine = d.MaShipper == s.MaShipper,
                              tenCuaHang = c.TenCuaHang, diaChiLay = c.DiaChi, sdtCuaHang = c.Hotline,
                              tenNguoiNhan = o.TenNguoiNhan, sdtNguoiNhan = o.SDTNguoiNhan, diaChiGiao = o.DiaChiNhan,
                          }).Take(100).ToListAsync(ct);
        return rows.Select(r => new
        {
            r.MaDonHang, r.MaVanDon, r.trangThai, r.LoaiDichVu, r.SoLanGiao, r.SoTienCOD, r.DaThuCOD, r.ThoiGianGiaoDuKien, r.ThoiGianHenGiaoLai,
            r.LyDoGiaoThatBai, r.mine, r.tenCuaHang, r.diaChiLay, r.sdtCuaHang, r.tenNguoiNhan, r.sdtNguoiNhan, r.diaChiGiao,
            allowedActions = ShipmentStateMachine.Allowed(r.trangThai).Where(a => a is not ShipmentAction.MarkReady and not ShipmentAction.Cancel and not ShipmentAction.CompleteReturn).ToList(),
        }).ToList();
    }

    public async Task<object> Detail(RequestActor actor, string maVanDon, CancellationToken ct)
    {
        var s = await Self(actor, ct);
        var d = await db.DonGiaoTanNoi.AsNoTracking().SingleOrDefaultAsync(x => x.MaVanDon == maVanDon && x.PhienBanQuyTrinh == 2, ct)
            ?? throw new ApiException(404, "Không tìm thấy vận đơn.", "SHIPMENT_NOT_FOUND");
        // A parcel in the open pool is visible to the carrier's shippers; once taken, only to its shipper.
        Guard.Require(d.MaDVVC == s.MaDVVC && (d.MaShipper == s.MaShipper || d.TrangThaiVanChuyen == ShipmentStatus.ReadyForPickup),
            "Bạn không có quyền xem vận đơn này.", 403, "FORBIDDEN");
        var o = await db.DonHang.AsNoTracking().SingleAsync(x => x.MaDonHang == d.MaDonHang, ct);
        var shop = await db.CuaHang.AsNoTracking().SingleAsync(x => x.MaCuaHang == o.MaCuaHang, ct);
        var items = await db.ChiTietDonHang.AsNoTracking().Where(x => x.MaDonHang == d.MaDonHang)
            .Select(x => new { x.SoLuong, ten = x.TenSanPhamSnapshot, hinhAnh = x.HinhAnhSnapshot }).ToListAsync(ct);
        var history = await db.LichSuVanChuyen.AsNoTracking().Where(x => x.MaDonHang == d.MaDonHang).OrderBy(x => x.ThoiGian)
            .Select(x => new { x.TrangThai, x.GhiChu, x.ThoiGian, x.LoaiNguoiThucHien }).ToListAsync(ct);
        return new
        {
            shipment = await ShipmentViewBuilder.Build(db, d.MaDonHang, ct),
            pickup = new { shop.TenCuaHang, shop.DiaChi, shop.Hotline, shop.KinhDo, shop.ViDo },
            dropoff = new { o.TenNguoiNhan, o.SDTNguoiNhan, o.DiaChiNhan, o.KinhDoNhan, o.ViDoNhan, o.GhiChu },
            items,
            history,
            mine = d.MaShipper == s.MaShipper,
        };
    }

    public async Task<object> OrderShipment(RequestActor actor, int orderId, CancellationToken ct)
    {
        var uid = actor.Id;
        var allowed = await db.DonHang.AnyAsync(x => x.MaDonHang == orderId && (actor.Role == "Admin" || actor.Role == "Staff"
            || actor.Role == "Buyer" && x.MaNguoiMua == uid
            || actor.Role == "Seller" && db.CuaHang.Any(c => c.MaCuaHang == x.MaCuaHang && c.MaNguoiBan == uid)), ct);
        Guard.Require(allowed, "Order not found.", 404);
        Guard.Require(await db.DonGiaoTanNoi.AnyAsync(x => x.MaDonHang == orderId, ct), "Đơn này không có vận đơn.", 404);
        return await ShipmentViewBuilder.Build(db, orderId, ct, maskShipperPhone: actor.Role == "Buyer");
    }

    public async Task<string> ShipmentCodeForSeller(RequestActor actor, int orderId, CancellationToken ct)
    {
        var uid = actor.Id;
        Guard.Require(actor.Role == "Seller" && await db.DonHang.AnyAsync(x => x.MaDonHang == orderId
            && db.CuaHang.Any(c => c.MaCuaHang == x.MaCuaHang && c.MaNguoiBan == uid), ct), "Order not found.", 404);
        return await db.DonGiaoTanNoi.Where(x => x.MaDonHang == orderId && x.MaVanDon != null).Select(x => x.MaVanDon!).SingleOrDefaultAsync(ct)
            ?? throw new ApiException(404, "Đơn này chưa có vận đơn.", "SHIPMENT_NOT_FOUND");
    }

    public async Task<object> Shippers(RequestActor actor, int? carrierId, CancellationToken ct)
    {
        // A dispatcher sees their own carrier; an admin sees every carrier unless one is chosen.
        int? carrier = carrierId;
        if (actor.Role != "Admin")
            carrier = (await Self(actor, ct)) is { LaDieuPhoi: true } s ? s.MaDVVC : throw new ApiException(403, "Chỉ điều phối viên được xem danh sách shipper.", "FORBIDDEN");
        var max = Math.Max(1, configuration.GetValue("Shipping:MaxActiveShipmentsPerShipper", 5));
        var rows = await (from x in db.NguoiGiaoHang.AsNoTracking()
                          join c in db.DonViVanChuyen.AsNoTracking() on x.MaDVVC equals c.MaDVVC
                          where carrier == null || x.MaDVVC == carrier
                          orderby c.TenDVVC, x.HoTen
                          select new
                          {
                              x.MaShipper, x.HoTen, x.SDT, x.TaiKhoan, x.MaDVVC, tenDVVC = c.TenDVVC, x.TrangThaiTaiKhoan, x.TrangThaiLamViec, x.LaDieuPhoi, x.CreatedAt,
                              dangPhuTrach = db.DonGiaoTanNoi.Count(d => d.MaShipper == x.MaShipper && OpenStatuses.Contains(d.TrangThaiVanChuyen)),
                          }).ToListAsync(ct);
        return rows.Select(x => new { x.MaShipper, x.HoTen, x.SDT, x.TaiKhoan, x.MaDVVC, x.tenDVVC, x.TrangThaiTaiKhoan, x.TrangThaiLamViec, x.LaDieuPhoi, x.CreatedAt, x.dangPhuTrach, toiDa = max }).ToList();
    }

    // One shipper with the parcels they are responsible for (admin only).
    public async Task<object> ShipperDetail(RequestActor actor, int shipperId, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được xem chi tiết shipper.", 403);
        var s = await db.NguoiGiaoHang.AsNoTracking().SingleOrDefaultAsync(x => x.MaShipper == shipperId, ct) ?? throw new ApiException(404, "Không tìm thấy shipper.");
        var carrier = await db.DonViVanChuyen.AsNoTracking().Where(x => x.MaDVVC == s.MaDVVC).Select(x => x.TenDVVC).SingleAsync(ct);
        var parcels = await (from d in db.DonGiaoTanNoi.AsNoTracking()
                             join o in db.DonHang.AsNoTracking() on d.MaDonHang equals o.MaDonHang
                             where d.MaShipper == shipperId && OpenStatuses.Contains(d.TrangThaiVanChuyen)
                             orderby d.ThoiGianGanShipper descending
                             select new { d.MaDonHang, d.MaVanDon, trangThai = d.TrangThaiVanChuyen, d.LoaiDichVu, d.SoLanGiao, d.SoTienCOD, o.TenNguoiNhan, o.DiaChiNhan }).ToListAsync(ct);
        var delivered = await db.DonGiaoTanNoi.CountAsync(x => x.MaShipper == shipperId && x.TrangThaiVanChuyen == ShipmentStatus.Delivered, ct);
        return new
        {
            s.MaShipper, s.HoTen, s.SDT, s.TaiKhoan, s.MaDVVC, tenDVVC = carrier, s.TrangThaiTaiKhoan, s.TrangThaiLamViec, s.LaDieuPhoi, s.CreatedAt,
            dangPhuTrach = parcels.Count, toiDa = Math.Max(1, configuration.GetValue("Shipping:MaxActiveShipmentsPerShipper", 5)), daGiao = delivered, parcels,
        };
    }

    // The dispatch board: parcels that still need a shipper (READY_FOR_PICKUP) or may still be reassigned (ASSIGNED).
    public async Task<object> DispatchQueue(RequestActor actor, int? carrierId, CancellationToken ct)
    {
        int? carrier = carrierId;
        if (actor.Role != "Admin")
            carrier = (await Self(actor, ct)) is { LaDieuPhoi: true } s ? s.MaDVVC : throw new ApiException(403, "Chỉ điều phối viên được xem hàng chờ phân công.", "FORBIDDEN");
        var rows = await (from d in db.DonGiaoTanNoi.AsNoTracking()
                          join o in db.DonHang.AsNoTracking() on d.MaDonHang equals o.MaDonHang
                          join shop in db.CuaHang.AsNoTracking() on o.MaCuaHang equals shop.MaCuaHang
                          join c in db.DonViVanChuyen.AsNoTracking() on d.MaDVVC equals c.MaDVVC
                          where d.PhienBanQuyTrinh == 2 && (carrier == null || d.MaDVVC == carrier)
                                && (d.TrangThaiVanChuyen == ShipmentStatus.ReadyForPickup || d.TrangThaiVanChuyen == ShipmentStatus.Assigned)
                          orderby d.TrangThaiVanChuyen, d.ThoiGianSanSang
                          select new
                          {
                              d.MaDonHang, d.MaVanDon, trangThai = d.TrangThaiVanChuyen, d.LoaiDichVu, d.SoTienCOD, d.ThoiGianGiaoDuKien, d.ThoiGianSanSang,
                              d.MaDVVC, tenDVVC = c.TenDVVC, d.MaShipper,
                              tenShipper = db.NguoiGiaoHang.Where(n => n.MaShipper == d.MaShipper).Select(n => n.HoTen).FirstOrDefault(),
                              tenCuaHang = shop.TenCuaHang, diaChiLay = shop.DiaChi, o.TenNguoiNhan, diaChiGiao = o.DiaChiNhan,
                          }).Take(200).ToListAsync(ct);
        return rows;
    }

    public async Task<object> CreateShipper(RequestActor actor, CreateShipperRequest r, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được tạo tài khoản shipper.", 403);
        Guard.Require(await db.DonViVanChuyen.AnyAsync(x => x.MaDVVC == r.MaDVVC, ct), "Không tìm thấy đơn vị vận chuyển.", 404);
        var account = UsernameRules.Normalize(r.TaiKhoan);
        Guard.Require(UsernameRules.Error(account, true, false) == null, UsernameRules.Error(account, true, false) ?? "Invalid username.");
        Guard.Require(r.MatKhau.Length >= 8 && System.Text.Encoding.UTF8.GetByteCount(r.MatKhau) <= 72, "Mật khẩu phải có ít nhất 8 ký tự và tối đa 72 byte.");
        Guard.Require(!await db.NguoiGiaoHang.AnyAsync(x => x.TaiKhoan == account, ct), "Tài khoản đã tồn tại.", 409);
        var s = new NguoiGiaoHang
        {
            MaDVVC = r.MaDVVC, HoTen = r.HoTen.Trim(), SDT = r.SDT.Trim(), TaiKhoan = account,
            MatKhauHash = BCrypt.Net.BCrypt.HashPassword(r.MatKhau), LaDieuPhoi = r.LaDieuPhoi,
        };
        db.NguoiGiaoHang.Add(s);
        await db.SaveChangesAsync(ct);
        return new { s.MaShipper, s.HoTen, s.SDT, s.TaiKhoan, s.MaDVVC, s.LaDieuPhoi, s.TrangThaiTaiKhoan };
    }

    public async Task<object> SetShipperStatus(RequestActor actor, int shipperId, string status, CancellationToken ct)
    {
        Guard.Require(actor.Role == "Admin", "Chỉ quản trị viên được khóa/mở tài khoản shipper.", 403);
        Guard.Require(status is "ACTIVE" or "DISABLED", "Trạng thái tài khoản không hợp lệ.", 400);
        var s = await db.NguoiGiaoHang.SingleOrDefaultAsync(x => x.MaShipper == shipperId, ct) ?? throw new ApiException(404, "Không tìm thấy shipper.");
        s.TrangThaiTaiKhoan = status;
        if (status == "DISABLED")
            s.TrangThaiLamViec = "OFFLINE";
        await db.SaveChangesAsync(ct);
        return new { s.MaShipper, s.TrangThaiTaiKhoan };
    }
}
