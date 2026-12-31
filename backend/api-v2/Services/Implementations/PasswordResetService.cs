using Microsoft.EntityFrameworkCore;
using System.Text;

namespace StillGood.Api.V2.Services.Implementations;

public sealed class PasswordResetService(V2DbContext db) : IPasswordResetService
{
    public async Task Reset(ResetPasswordRequest request, CancellationToken ct)
    {
        Require(request.Password.Length >= 8 && Encoding.UTF8.GetByteCount(request.Password) <= 72,
            "Mật khẩu phải có ít nhất 8 ký tự và không vượt quá 72 byte.");
        var email = request.Email.Trim();
        var phone = request.PhoneNumber.Trim();
        var localPhone = phone.StartsWith("+84") ? "0" + phone[3..] : phone;
        var internationalPhone = "+84" + localPhone[1..];
        var buyer = await db.NguoiMua.AsNoTracking().SingleOrDefaultAsync(
            x => x.Email == email && (x.SDT == localPhone || x.SDT == internationalPhone)
                && x.TrangThai == "ACTIVE", ct);
        Require(buyer != null, "Email và số điện thoại không khớp với tài khoản. Vui lòng kiểm tra lại.");
        var oldHash = buyer!.MatKhauHash;
        var newHash = BCrypt.Net.BCrypt.HashPassword(request.Password);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Recheck account details in the write in case they changed during the request.
        var changed = await db.NguoiMua.Where(x => x.MaNguoiMua == buyer.MaNguoiMua
            && x.Email == email && (x.SDT == localPhone || x.SDT == internationalPhone)
            && x.TrangThai == "ACTIVE" && x.MatKhauHash == oldHash)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.MatKhauHash, newHash), ct);
        Require(changed == 1, "Thông tin tài khoản đã thay đổi. Vui lòng thử lại.");
        // Seller accounts created from this buyer share the same credentials.
        await db.NguoiBan.Where(x => x.TaiKhoan == buyer.TaiKhoan && x.MatKhauHash == oldHash)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.MatKhauHash, newHash), ct);
        await transaction.CommitAsync(ct);
    }
}
