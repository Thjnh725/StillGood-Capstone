using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class AccountService(V2DbContext db) : IAccountService
{

    public async Task<bool> IsAccountActive(RequestActor user, CancellationToken ct)
    {
        var id = user.Id;
        return user.Role switch
        {
            "Buyer" => await db.NguoiMua.AnyAsync(x => x.MaNguoiMua == id && x.TrangThai == "ACTIVE", ct),
            "Seller" => await db.NguoiBan.AnyAsync(x => x.MaNguoiBan == id && x.TrangThaiTaiKhoan == "ACTIVE", ct),
            "Staff" or "Admin" => await (from s in db.NhanVien
                                         join r in db.QuyenHeThong on s.MaQuyenHeThong equals r.MaQuyenHeThong
                                         where s.MaNhanVien == id && s.TrangThai == "ACTIVE" && r.MaQuyen == (user.Role == "Admin" ? "ADMIN" : "STAFF")
                                         select s.MaNhanVien).AnyAsync(ct),
            "Shipper" => await db.NguoiGiaoHang.AnyAsync(x => x.MaShipper == id && x.TrangThaiTaiKhoan == "ACTIVE", ct),
            _ => false
        };
    }

}

