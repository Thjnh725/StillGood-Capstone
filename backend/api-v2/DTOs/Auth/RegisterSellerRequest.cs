using System.ComponentModel.DataAnnotations;

namespace StillGood.Api.V2.DTOs.Auth;

public sealed record RegisterSellerRequest(
    [Required, EmailAddress, MaxLength(100)] string Email,
    [Required, MaxLength(15)] string PhoneNumber,
    [Required, RegularExpression(@"^\d{12}$", ErrorMessage = "Citizen ID must be exactly 12 digits.")] string CitizenId,
    [MaxLength(500)] string? FrontImage = null,
    [MaxLength(500)] string? BackImage = null,
    [MinLength(2), MaxLength(100)] string? FullName = null);
