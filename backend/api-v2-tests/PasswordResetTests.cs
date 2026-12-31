using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.DTOs.Auth;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Services.Implementations;

internal static class PasswordResetTests
{
    public static void Run()
    {
        void Check(bool condition, string name)
        {
            if (!condition) throw new Exception(name);
            Console.WriteLine("PASS " + name);
        }
        // MVC validates positional record metadata on constructor parameters.
        bool Valid(ResetPasswordRequest request) => typeof(ResetPasswordRequest).GetConstructors()[0]
            .GetParameters().All(parameter => Validator.TryValidateValue(
                typeof(ResetPasswordRequest).GetProperty(parameter.Name!)!.GetValue(request),
                new ValidationContext(request), [], parameter.GetCustomAttributes(typeof(ValidationAttribute), true).Cast<ValidationAttribute>()));
        Check(Valid(new("buyer@example.com", "0912345678", "new-password")), "email and local phone accepted");
        Check(Valid(new("buyer@example.com", "+84912345678", "new-password")), "international Vietnamese phone accepted");
        Check(!Valid(new("", "0912345678", "new-password")), "email cannot be omitted");
        Check(!Valid(new("buyer@example.com", "", "new-password")), "phone cannot be omitted");
        Check(!Valid(new("invalid-email", "0912345678", "new-password")), "invalid email rejected");
        Check(!Valid(new("buyer@example.com", "12345", "new-password")), "invalid phone rejected");
        Check(!Valid(new("buyer@example.com", "0912345678", "short")), "short password rejected");
        Check(!Valid(new("buyer@example.com", "0912345678", new string('a', 73))), "overlong password rejected");
        foreach (var password in new[] { "short", new string('ậ', 25) })
        {
            try
            {
                new PasswordResetService(null!).Reset(new("buyer@example.com", "0912345678", password), default).GetAwaiter().GetResult();
                throw new Exception("Expected password rejection");
            }
            catch (ApiException ex) when (ex.Status == 400) { Console.WriteLine("PASS password length and UTF-8 byte limit enforced before database access"); }
        }
        Check(Attribute.IsDefined(typeof(PasswordResetController), typeof(AllowAnonymousAttribute)), "recovery available while signed out");
        Check(Attribute.IsDefined(typeof(PasswordResetController), typeof(EnableRateLimitingAttribute)), "recovery endpoint rate limited");
    }
}
