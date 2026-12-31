using Microsoft.EntityFrameworkCore;
using System.Data;
using System.IdentityModel.Tokens.Jwt;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
namespace StillGood.Api.V2.Services.Implementations;

public sealed class ProfileService(V2DbContext db) : IProfileService
{

    public async Task<object> Profile(RequestActor user, CancellationToken ct)
    {
        var id = user.Id;
        if (user.Role == "Buyer")
            return await db.NguoiMua.Where(x => x.MaNguoiMua == id).Select(x => new { id = x.MaNguoiMua, x.HoVaTen, x.Email, x.SDT, x.AnhDaiDien, x.TrangThai,
                sellerApplication = db.NguoiBan.Where(s => s.TaiKhoan == x.TaiKhoan).Select(s => new
                {
                    s.HoVaTen, s.Email, s.SDT, s.CCCD, s.AnhCCCDMatTruoc, s.AnhCCCDMatSau, s.TrangThaiXetDuyet, s.LyDoTuChoi,
                    store = db.CuaHang.Where(c => c.MaNguoiBan == s.MaNguoiBan).OrderBy(c => c.MaCuaHang).Select(c => new
                    {
                        c.MaCuaHang, c.TenCuaHang, c.DiaChi, c.MoTa, c.MaSoThue, c.LoaiHinhKinhDoanh,
                        c.ViDo, c.KinhDo, c.HinhAnh, c.HinhAnhGiayPhep
                    }).FirstOrDefault()
                }).FirstOrDefault()
            }).SingleAsync(ct);
        if (user.Role == "Seller")
            return await db.NguoiBan.Where(x => x.MaNguoiBan == id).Select(x => new { id = x.MaNguoiBan, x.HoVaTen, x.Email, x.SDT, x.CCCD, x.AnhCCCDMatTruoc, x.AnhCCCDMatSau, x.TrangThaiTaiKhoan, x.TrangThaiXetDuyet, x.LyDoTuChoi }).SingleAsync(ct);
        return await db.NhanVien.Where(x => x.MaNhanVien == id).Select(x => new { id = x.MaNhanVien, x.HoVaTen, x.Email, x.SDT, x.TrangThai }).SingleAsync(ct);
    }

    public async Task UpdateProfile(RequestActor user, ProfileRequest r, CancellationToken ct)
    {
        var id = user.Id;
        if (user.Role == "Buyer")
        {
            var u = await db.NguoiMua.SingleAsync(x => x.MaNguoiMua == id, ct);
            u.HoVaTen = r.FullName;
            u.Email = r.Email;
            u.SDT = r.PhoneNumber;
            u.UpdatedAt = DateTime.UtcNow;
        }
        else if (user.Role == "Seller")
        {
            Require(!string.IsNullOrWhiteSpace(r.Email) && !string.IsNullOrWhiteSpace(r.PhoneNumber), "Seller email and phone are required.");
            var u = await db.NguoiBan.SingleAsync(x => x.MaNguoiBan == id, ct);
            u.HoVaTen = r.FullName;
            u.Email = r.Email!;
            u.SDT = r.PhoneNumber!;
            u.UpdatedAt = DateTime.UtcNow;
        }
        else
        {
            Require(!string.IsNullOrWhiteSpace(r.Email), "Staff email is required.");
            var u = await db.NhanVien.SingleAsync(x => x.MaNhanVien == id, ct);
            u.HoVaTen = r.FullName;
            u.Email = r.Email!;
            u.SDT = r.PhoneNumber;
            u.UpdatedAt = DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
    }

    public async Task ChangePassword(RequestActor user, PasswordRequest r, CancellationToken ct)
    {
        Require(r.NewPassword.Length >= 8 && Encoding.UTF8.GetByteCount(r.NewPassword) <= 72, "Password must contain at least 8 characters and not exceed 72 UTF-8 bytes.");
        var id = user.Id;
        string hash;
        if (user.Role == "Buyer")
        {
            var u = await db.NguoiMua.SingleAsync(x => x.MaNguoiMua == id, ct);
            hash = u.MatKhauHash;
            Require(PasswordVerifier.Verify(r.CurrentPassword, hash), "Incorrect password.", 401);
            u.MatKhauHash = BCrypt.Net.BCrypt.HashPassword(r.NewPassword);
        }
        else if (user.Role == "Seller")
        {
            var u = await db.NguoiBan.SingleAsync(x => x.MaNguoiBan == id, ct);
            hash = u.MatKhauHash;
            Require(PasswordVerifier.Verify(r.CurrentPassword, hash), "Incorrect password.", 401);
            u.MatKhauHash = BCrypt.Net.BCrypt.HashPassword(r.NewPassword);
        }
        else
        {
            var u = await db.NhanVien.SingleAsync(x => x.MaNhanVien == id, ct);
            hash = u.MatKhauHash;
            Require(PasswordVerifier.Verify(r.CurrentPassword, hash), "Incorrect password.", 401);
            u.MatKhauHash = BCrypt.Net.BCrypt.HashPassword(r.NewPassword);
        }
        await db.SaveChangesAsync(ct);
    }

}

