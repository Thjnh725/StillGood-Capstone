using System.ComponentModel.DataAnnotations;

namespace StillGood.Api.V2.DTOs.Auth;

public sealed record ResetPasswordRequest(
    [Required, EmailAddress, MaxLength(100)] string Email,
    [Required, MaxLength(15), RegularExpression(@"^(?:\+84|0)(?:3|5|7|8|9)\d{8}$")] string PhoneNumber,
    [Required(AllowEmptyStrings = true), MinLength(8), MaxLength(72)] string Password);
