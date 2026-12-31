using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
namespace StillGood.Api.V2.Security;

public static class UsernameRules
{
    public const string WhitespaceError = "Tên tài khoản không được chứa khoảng trắng.";
    public static string Normalize(string? value) => value?.Trim() ?? "";
    public static string? Error(string? value, bool registration, bool buyer = true)
    {
        var name = Normalize(value);
        if (registration && name.Any(char.IsWhiteSpace)) return WhitespaceError;
        if (name.Length < (registration && buyer ? 4 : 1) || name.Length > 50)
            return "Tên tài khoản phải có " + (registration && buyer ? "4" : "1") + "–50 ký tự.";
        if (registration && buyer && !Regex.IsMatch(name, @"^[A-Za-z0-9][A-Za-z0-9._]{3,49}$"))
            return "Tên tài khoản chỉ gồm chữ không dấu, số, dấu chấm hoặc gạch dưới.";
        return null;
    }
}

[AttributeUsage(AttributeTargets.Parameter | AttributeTargets.Property)]
public sealed class UsernameAttribute(bool registration = false, bool buyer = true) : ValidationAttribute
{
    protected override ValidationResult? IsValid(object? value, ValidationContext context)
        => UsernameRules.Error(value as string, registration, buyer) is { } error
            ? new ValidationResult(error) : ValidationResult.Success;
}
