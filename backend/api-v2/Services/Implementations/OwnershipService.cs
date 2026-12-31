using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class OwnershipService(V2DbContext db) : IOwnershipService
{

    public async Task<CuaHang> OwnedStore(int storeId, int sellerId, CancellationToken ct, bool approved = false)
    {
        var store = await db.CuaHang.SingleOrDefaultAsync(x => x.MaCuaHang == storeId && x.MaNguoiBan == sellerId, ct) ?? throw new ApiException(404, "Không tìm thấy cửa hàng thuộc tài khoản người bán hiện tại.");
        if (approved)
        {
            Require(await db.NguoiBan.AnyAsync(x => x.MaNguoiBan == sellerId && x.TrangThaiXetDuyet == "APPROVED" && x.TrangThaiTaiKhoan == "ACTIVE", ct), "Hồ sơ người bán chưa được Admin phê duyệt, chưa thể thao tác.", 409);
            Require(store.TrangThaiXetDuyet == "APPROVED" && store.TrangThaiHoatDong == "ACTIVE", "Cửa hàng chưa được Admin phê duyệt hoặc chưa hoạt động.", 409);
        }
        return store;
    }

    public async Task<SanPham> OwnedProduct(int id, int sellerId, CancellationToken ct)
    {
        var p = await db.SanPham.SingleOrDefaultAsync(x => x.MaSanPham == id && x.TrangThai != "DELETED", ct) ?? throw new ApiException(404, "Không tìm thấy sản phẩm.");
        await OwnedStore(p.MaCuaHang, sellerId, ct);
        return p;
    }

}

