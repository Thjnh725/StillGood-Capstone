using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class ApprovalService(V2DbContext db) : IApprovalService
{

    public async Task<object> Sellers(RequestActor actor, CancellationToken ct) => await db.NguoiBan
        .Where(s => s.TrangThaiXetDuyet != "APPROVED" || db.CuaHang.Any(c => c.MaNguoiBan == s.MaNguoiBan && c.TrangThaiXetDuyet != "APPROVED"))
        .AsNoTracking().OrderByDescending(s => s.MaNguoiBan)
        .Select(s => new
        {
            s.MaNguoiBan, s.HoVaTen, s.TaiKhoan, s.Email, s.SDT, s.CCCD,
            s.AnhCCCDMatTruoc, s.AnhCCCDMatSau, s.TrangThaiXetDuyet, s.LyDoTuChoi,
            stores = db.CuaHang.Where(c => c.MaNguoiBan == s.MaNguoiBan).OrderBy(c => c.MaCuaHang)
                .Select(c => new { c.MaCuaHang, c.TenCuaHang, c.DiaChi, c.MaSoThue, c.HinhAnhGiayPhep, c.TrangThaiXetDuyet, c.LyDoTuChoi }).ToList()
        }).ToListAsync(ct);

    public async Task Seller(RequestActor actor, int id, StatusRequest r, CancellationToken ct)
    {
        Check(actor, r);
        await using var transaction = db.Database.CurrentTransaction == null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        var seller = await db.NguoiBan.SingleOrDefaultAsync(s => s.MaNguoiBan == id, ct)
            ?? throw new ApiException(404, "Không tìm thấy người bán.");
        Guard.Require(seller.TrangThaiTaiKhoan == "ACTIVE", "Tài khoản người bán đang bị khóa hoặc vô hiệu hóa.", 409);
        var stores = await db.CuaHang.Where(c => c.MaNguoiBan == id).OrderBy(c => c.MaCuaHang).ToListAsync(ct);
        if (r.TrangThai == "APPROVED")
        {
            Guard.Require(!string.IsNullOrWhiteSpace(seller.AnhCCCDMatTruoc) && !string.IsNullOrWhiteSpace(seller.AnhCCCDMatSau), "Chưa có đủ ảnh CCCD (mặt trước và mặt sau), không thể phê duyệt.");
            Guard.Require(stores.Count > 0, "Cần bổ sung hồ sơ cửa hàng trước khi phê duyệt.", 409);
            Guard.Require(stores.Where(c => c.TrangThaiXetDuyet != "APPROVED").All(c => !string.IsNullOrWhiteSpace(c.HinhAnhGiayPhep)), "Cửa hàng chưa có ảnh giấy phép kinh doanh, không thể phê duyệt.");
        }
        var now = DateTime.UtcNow;
        seller.TrangThaiXetDuyet = r.TrangThai;
        seller.MaNhanVienXetDuyet = actor.Id;
        seller.NgayXetDuyet = now;
        seller.UpdatedAt = now;
        seller.LyDoTuChoi = r.TrangThai == "APPROVED" ? null : r.LyDo;
        foreach (var store in stores)
        {
            // Keep already approved stores unchanged when approving a new application.
            if (r.TrangThai == "APPROVED" && store.TrangThaiXetDuyet == "APPROVED") continue;
            store.TrangThaiXetDuyet = r.TrangThai;
            store.TrangThaiHoatDong = r.TrangThai == "APPROVED" && !Domain.StorePayoutPolicy.IsFrozen(store) ? "ACTIVE" : "INACTIVE";
            store.MaNhanVienXetDuyet = actor.Id;
            store.NgayXetDuyet = now;
            store.UpdatedAt = now;
            store.LyDoTuChoi = r.TrangThai == "APPROVED" ? null : r.LyDo;
        }
        await db.SaveChangesAsync(ct);
        if (transaction != null) await transaction.CommitAsync(ct);
    }

    public async Task<object> Stores(RequestActor actor, CancellationToken ct) => await db.CuaHang.Where(x => x.TrangThaiXetDuyet != "APPROVED").AsNoTracking().ToListAsync(ct);

    public async Task Store(RequestActor actor, int id, StatusRequest r, CancellationToken ct)
    {
        var sellerId = await db.CuaHang.Where(c => c.MaCuaHang == id).Select(c => (int?)c.MaNguoiBan).SingleOrDefaultAsync(ct)
            ?? throw new ApiException(404, "Không tìm thấy cửa hàng.");
        await Seller(actor, sellerId, r, ct);
    }

    private static void Check(RequestActor actor, StatusRequest r)
    {
        Guard.Require(r.TrangThai is "APPROVED" or "REJECTED" or "REQUIRES_UPDATE", "Quyết định không hợp lệ.");
        Guard.Require(r.TrangThai == "APPROVED" || !string.IsNullOrWhiteSpace(r.LyDo), "Vui lòng nhập lý do.");
    }

    public async Task<object> Overview(RequestActor actor, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var from30 = now.AddDays(-30);
        var completed = db.DonHang.Where(x => x.TrangThaiDonHang == "COMPLETED");
        var openComplaintStatuses = new[] { "CLOSED", "RESOLVED", "REJECTED" };
        var top = await (from o in completed
                          where o.NgayDatHang >= from30
                          group o by o.MaCuaHang into g
                          orderby g.Sum(x => x.TongTien) descending
                          select new { MaCuaHang = g.Key, DoanhThu = g.Sum(x => x.TongTien), SoDon = g.Count() })
            .Take(10).ToListAsync(ct);
        var storeIds = top.Select(x => x.MaCuaHang).ToList();
        var storeNames = await db.CuaHang.Where(x => storeIds.Contains(x.MaCuaHang))
            .Select(x => new { x.MaCuaHang, x.TenCuaHang }).ToListAsync(ct);
        // Hoa hồng/doanh thu đã trừ phí của sàn: thực từ sổ cái ví, không
        // suy diễn lại từ TongTien, để luôn khớp với số liệu người bán thấy.
        var orderStats = await db.DonHang.GroupBy(x => 1).Select(g => new
        {
            Total = g.Count(), Completed = g.Count(x => x.TrangThaiDonHang == "COMPLETED"),
            Revenue = g.Sum(x => x.TrangThaiDonHang == "COMPLETED" ? x.TongTien : 0m),
            Recent = g.Count(x => x.NgayDatHang >= from30),
            RecentRevenue = g.Sum(x => x.TrangThaiDonHang == "COMPLETED" && x.NgayDatHang >= from30 ? x.TongTien : 0m)
        }).SingleOrDefaultAsync(ct);
        var ledgerStats = await db.SoCaiVi.Where(x => x.ThoiGian >= from30 && (x.LoaiBut == "HOA_HONG" || x.LoaiBut == "PHI_THANH_TOAN"))
            .GroupBy(x => x.LoaiBut).Select(g => new { Type = g.Key, Total = -g.Sum(x => x.SoTien) })
            .ToDictionaryAsync(x => x.Type, x => x.Total, ct);
        var storeStats = await db.CuaHang.GroupBy(x => 1).Select(g => new
        {
            Approved = g.Count(x => x.TrangThaiXetDuyet == "APPROVED"),
            Waiting = g.Count(x => x.TrangThaiXetDuyet != "APPROVED")
        }).SingleOrDefaultAsync(ct);
        var walletStats = await db.ViCuaHang.GroupBy(x => 1).Select(g => new
        {
            Available = g.Sum(x => x.SoDuKhaDung), Held = g.Sum(x => x.SoDuTamGiu)
        }).SingleOrDefaultAsync(ct);
        return new
        {
            tongDonHang = orderStats?.Total ?? 0,
            donHoanThanh = orderStats?.Completed ?? 0,
            tongDoanhThu = orderStats?.Revenue ?? 0m,
            don30Ngay = orderStats?.Recent ?? 0,
            doanhThu30Ngay = orderStats?.RecentRevenue ?? 0m,
            hoaHong30Ngay = ledgerStats.GetValueOrDefault("HOA_HONG"),
            phiThanhToan30Ngay = ledgerStats.GetValueOrDefault("PHI_THANH_TOAN"),
            soCuaHangHoatDong = storeStats?.Approved ?? 0,
            soNguoiBanChoDuyet = await db.NguoiBan.CountAsync(x => x.TrangThaiXetDuyet != "APPROVED", ct),
            soCuaHangChoDuyet = storeStats?.Waiting ?? 0,
            soKhieuNaiDangMo = await db.KhieuNai.CountAsync(x => !openComplaintStatuses.Contains(x.TrangThai), ct),
            soBaoCaoDanhGiaCho = await db.BaoCaoDanhGia.CountAsync(x => x.TrangThai == "SUBMITTED", ct),
            tongSoDuKhaDungToanSan = walletStats?.Available ?? 0m,
            tongSoDuTamGiuToanSan = walletStats?.Held ?? 0m,
            soYeuCauRutTienChoDuyet = await db.RutTien.CountAsync(x => x.TrangThai == "CHO_DUYET", ct),
            topCuaHang30Ngay = top.Select(x => new
            {
                x.MaCuaHang,
                tenCuaHang = storeNames.FirstOrDefault(s => s.MaCuaHang == x.MaCuaHang)?.TenCuaHang,
                doanhThu = x.DoanhThu,
                soDon = x.SoDon,
            }),
        };
    }

    public async Task<object> StoreFinance(RequestActor actor, CancellationToken ct)
    {
        Guard.Require(actor.Role is "Staff" or "Admin", "Không có quyền.", 403);
        // The existing endpoint returns ALL approved stores; do not silently truncate the response.
        var approvedIds = db.CuaHang.Where(x => x.TrangThaiXetDuyet == "APPROVED").Select(x => x.MaCuaHang);
        var now = DateTime.UtcNow;
        var from30 = now.AddDays(-30);
        var gmv = await db.DonHang.Where(x => approvedIds.Contains(x.MaCuaHang) && x.TrangThaiDonHang == "COMPLETED" && x.NgayDatHang >= from30)
            .GroupBy(x => x.MaCuaHang)
            .Select(g => new { MaCuaHang = g.Key, Gmv = g.Sum(x => x.TienHang), SoDon = g.Count() })
            .ToDictionaryAsync(x => x.MaCuaHang, ct);
        var hoaHong = await db.SoCaiVi.Where(x => approvedIds.Contains(x.MaCuaHang) && x.LoaiBut == "HOA_HONG" && x.ThoiGian >= from30)
            .GroupBy(x => x.MaCuaHang).Select(g => new { MaCuaHang = g.Key, HoaHong = -g.Sum(x => x.SoTien) })
            .ToDictionaryAsync(x => x.MaCuaHang, ct);
        var hoanTru = await db.SoCaiVi.Where(x => approvedIds.Contains(x.MaCuaHang) && x.LoaiBut == "TRU_HOAN_TIEN" && x.ThoiGian >= from30)
            .GroupBy(x => x.MaCuaHang).Select(g => new { MaCuaHang = g.Key, HoanTru = -g.Sum(x => x.SoTien) })
            .ToDictionaryAsync(x => x.MaCuaHang, ct);
        var wallets = await db.ViCuaHang.AsNoTracking().Where(x => approvedIds.Contains(x.MaCuaHang)).Select(x => new { x.MaCuaHang, x.SoDuKhaDung, x.SoDuTamGiu }).ToDictionaryAsync(x => x.MaCuaHang, ct);
        var stores = await db.CuaHang.Where(x => x.TrangThaiXetDuyet == "APPROVED")
            .Select(x => new { x.MaCuaHang, x.TenCuaHang }).ToListAsync(ct);
        return stores.Select(s => new
        {
            s.MaCuaHang,
            s.TenCuaHang,
            gmv30Ngay = gmv.GetValueOrDefault(s.MaCuaHang)?.Gmv ?? 0,
            soDon30Ngay = gmv.GetValueOrDefault(s.MaCuaHang)?.SoDon ?? 0,
            hoaHong30Ngay = hoaHong.GetValueOrDefault(s.MaCuaHang)?.HoaHong ?? 0,
            hoanTru30Ngay = hoanTru.GetValueOrDefault(s.MaCuaHang)?.HoanTru ?? 0,
            soDuKhaDung = wallets.GetValueOrDefault(s.MaCuaHang)?.SoDuKhaDung ?? 0,
            soDuTamGiu = wallets.GetValueOrDefault(s.MaCuaHang)?.SoDuTamGiu ?? 0,
        }).OrderByDescending(x => x.gmv30Ngay).ToList();
    }

}

