using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Profile;

public sealed record ProfileRequest([Required, MaxLength(100)] string FullName, [EmailAddress, MaxLength(100)] string? Email, [MaxLength(15)] string? PhoneNumber);

