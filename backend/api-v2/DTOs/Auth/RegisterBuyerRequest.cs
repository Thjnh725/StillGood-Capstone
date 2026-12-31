using System.ComponentModel.DataAnnotations;
using StillGood.Api.V2.Security;

namespace StillGood.Api.V2.DTOs.Auth;

public sealed record RegisterBuyerRequest(
    [Username(registration: true)] string Username,
    [Required(AllowEmptyStrings = true), MinLength(8), MaxLength(72)] string Password,
    [Required, MinLength(2), MaxLength(100)] string FullName,
    [Required, EmailAddress, MaxLength(100)] string Email,
    [Required, MaxLength(15), RegularExpression(@"^(?:\+84|0)(?:3|5|7|8|9)\d{8}$", ErrorMessage = "Phone number is invalid.")] string PhoneNumber);
