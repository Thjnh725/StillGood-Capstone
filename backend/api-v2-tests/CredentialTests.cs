using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Options;
using StillGood.Api.V2.Data;
using StillGood.Api.V2.DTOs.Auth;
using StillGood.Api.V2.DTOs.Profile;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Options;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class CredentialTests
{
    static int passed;
    static void Check(bool ok, string label) { if (!ok) throw new Exception(label); passed++; Console.WriteLine("PASS " + label); }
    static bool Valid(object request) => request.GetType().GetConstructors()[0].GetParameters().All(p =>
        Validator.TryValidateValue(request.GetType().GetProperty(p.Name!)!.GetValue(request), new ValidationContext(request), [],
            p.GetCustomAttributes(typeof(ValidationAttribute), true).Cast<ValidationAttribute>()));

    public static async Task Run(bool existing)
    {
        Check(UsernameRules.Normalize("  nguyenvana  ") == "nguyenvana", "username outer spaces removed");
        Check(UsernameRules.Normalize("  NguyenVanA  ") == "NguyenVanA", "username case preserved");
        var registration = new RegisterBuyerRequest("  nguyenvana  ", "abc12345", "Test User", "test@example.com", "0912345678");
        Check(Valid(registration), "MVC registration accepts padded username before service normalization");
        foreach (var name in new[] { "nguyen van a", "nguyen\tvan", "nguyen\u00a0van" })
        {
            Check(!Valid(registration with { Username = name }), "MVC rejects internal whitespace");
            Check(UsernameRules.Error(name, true) == "Tên tài khoản không được chứa khoảng trắng.", "specific whitespace error");
            try { await new AuthService(null!, null!, null!).RegisterBuyer(registration with { Username = name }, default); throw new Exception("Service accepted whitespace"); }
            catch (ApiException ex) { Check(ex.Status == 400 && ex.Message == UsernameRules.WhitespaceError, "service rejects whitespace without frontend/MVC"); }
        }
        Check(Valid(new LoginRequest("  nguyenvana  ", "abc12345")), "MVC login accepts padded username");
        var passwords = new[] { "abc12345", "abc12345 ", " abc12345", "abc 12345", "        " };
        foreach (var password in passwords)
        {
            Check(Valid(registration with { Password = password }), "registration accepts exact spaced password");
            Check(Valid(new LoginRequest("buyer", password)), "login accepts exact spaced password");
            Check(Valid(new PasswordRequest(password, password)), "change password accepts exact spaces");
            Check(Valid(new ResetPasswordRequest("test@example.com", "0912345678", password)), "reset accepts exact spaces");
            var hash = BCrypt.Net.BCrypt.HashPassword(password, workFactor: 4);
            Check(PasswordVerifier.Verify(password, hash), "existing verifier accepts exact password");
            foreach (var other in passwords.Where(x => x != password))
                Check(!PasswordVerifier.Verify(other, hash), "password variants cannot authenticate");
        }
        Check(!Valid(new LoginRequest("buyer", "")), "empty password rejected");
        if (existing) await Existing();
        Console.WriteLine($"Credential checks: {passed} PASS");
    }

    // Read-only checks: no SaveChanges, account creation, reset or external notification.
    static async Task Existing()
    {
        await using var db = new V2DbContext(new DbContextOptionsBuilder<V2DbContext>().UseSqlServer(
            "Server=localhost;Database=StillGoodLocal;Integrated Security=True;TrustServerCertificate=True").AddInterceptors(new RejectWrites()).Options);
        var rows = (await db.NguoiMua.AsNoTracking().Where(x => x.TrangThai == "ACTIVE").Select(x => new { Name = x.TaiKhoan, Hash = x.MatKhauHash }).ToListAsync()).Select(x => (x.Name, x.Hash, Role: "buyer"))
            .Concat((await db.NguoiBan.AsNoTracking().Where(x => x.TrangThaiTaiKhoan == "ACTIVE").Select(x => new { Name = x.TaiKhoan, Hash = x.MatKhauHash }).ToListAsync()).Select(x => (x.Name, x.Hash, Role: "seller")))
            .Concat((await db.NhanVien.AsNoTracking().Where(x => x.TrangThai == "ACTIVE").Select(x => new { Name = x.TaiKhoan, Hash = x.MatKhauHash }).ToListAsync()).Select(x => (x.Name, x.Hash, Role: "admin")))
            .Concat((await db.NguoiGiaoHang.AsNoTracking().Where(x => x.TrangThaiTaiKhoan == "ACTIVE").Select(x => new { Name = x.TaiKhoan, Hash = x.MatKhauHash }).ToListAsync()).Select(x => (x.Name, x.Hash, Role: "shipper"))).ToList();
        Check(rows.All(x => x.Name == UsernameRules.Normalize(x.Name)), "existing active usernames have no outer whitespace");
        var auth = new AuthService(db, Options.Create(new JwtOptions { SecretKey = new string('x', 64), Issuer = "credential-test", Audience = "credential-test" }), new TokenRevocations());
        var buyer = rows.FirstOrDefault(x => x.Role == "buyer" && UsernameRules.Error(x.Name, true) == null);
        if (buyer.Name != null)
        {
            try { await auth.RegisterBuyer(new RegisterBuyerRequest("  " + buyer.Name + "  ", "abc12345 ", "Test User", "unused@example.com", "0912345678"), default); throw new Exception("Duplicate registration accepted"); }
            catch (ApiException ex) { Check(ex.Status == 409, "existing duplicate username rejected after normalization before insert"); }
        }
        foreach (var role in new[] { "buyer", "seller", "admin", "shipper" })
        {
            var sample = rows.FirstOrDefault(x => x.Role == role);
            if (sample.Name != null)
            {
                var wrong = Guid.NewGuid().ToString("N") + " ";
                Check(!PasswordVerifier.Verify(wrong, sample.Hash), "negative fixture differs from existing " + role + " password");
                try { await auth.Login(new LoginRequest("  " + sample.Name + "  ", wrong), role, default); throw new Exception("Wrong password accepted"); }
                catch (ApiException ex) { Check(ex.Status == 401 && ex.Message == "Tên đăng nhập hoặc mật khẩu không chính xác.", "existing " + role + " wrong password returns generic 401"); }
            }
            var found = rows.Where(x => x.Role == role).Take(5).FirstOrDefault(x => PasswordVerifier.Verify("Password123!", x.Hash));
            if (found.Name == null) { Console.WriteLine("SKIP existing " + role + ": no known local fixture credential"); continue; }
            Check(await auth.Login(new LoginRequest("  " + found.Name + "  ", "Password123!"), role, default) != null, "existing " + role + " logs in with padded username");
            if (role == "buyer")
            {
                try { await auth.RegisterBuyer(new RegisterBuyerRequest("  " + found.Name + "  ", "abc12345 ", "Test User", "unused@example.com", "0912345678"), default); throw new Exception("Duplicate registration accepted"); }
                catch (ApiException ex) { Check(ex.Status == 409, "duplicate username checked after normalization before any insert"); }
            }
            foreach (var wrong in new[] { " Password123!", "Password123! " })
            {
                try { await auth.Login(new LoginRequest(found.Name, wrong), role, default); throw new Exception("Whitespace variant accepted"); }
                catch (ApiException ex) { Check(ex.Status == 401, "existing " + role + " rejects changed password whitespace"); }
            }
        }
    }

    sealed class RejectWrites : SaveChangesInterceptor
    {
        public override InterceptionResult<int> SavingChanges(DbContextEventData data, InterceptionResult<int> result)
            => throw new InvalidOperationException("Credential audit forbids database writes.");
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data, InterceptionResult<int> result, CancellationToken ct = default)
            => throw new InvalidOperationException("Credential audit forbids database writes.");
    }
}
