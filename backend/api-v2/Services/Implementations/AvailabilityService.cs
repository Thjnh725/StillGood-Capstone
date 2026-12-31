using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class AvailabilityService(V2DbContext db) : IAvailabilityService
{
    internal static IQueryable<int> SellableStoreIds(V2DbContext db) =>
        from store in db.CuaHang
        join seller in db.NguoiBan on store.MaNguoiBan equals seller.MaNguoiBan
        where store.TrangThaiHoatDong == "ACTIVE" && store.TrangThaiXetDuyet == "APPROVED"
            && seller.TrangThaiTaiKhoan == "ACTIVE" && seller.TrangThaiXetDuyet == "APPROVED"
        select store.MaCuaHang;

    public async Task CheckSellable(LoSanPham lot, SanPham p, int quantity, DateTime now, CancellationToken ct)
    {
        Require(Pricing.Sellable(lot, now) && p.TrangThai == "ACTIVE" && lot.SoLuongTon >= quantity, "Lô hàng đã hết hạn, ngừng bán hoặc không đủ số lượng tồn kho.", 409);
        Require(await SellableStoreIds(db).AnyAsync(id => id == p.MaCuaHang, ct), "Cửa hàng hiện không thể nhận đơn hàng.", 409);
    }

}

