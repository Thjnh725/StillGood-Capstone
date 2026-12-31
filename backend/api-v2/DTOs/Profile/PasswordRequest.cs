using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Profile;

public sealed record PasswordRequest([Required(AllowEmptyStrings = true), MinLength(1), MaxLength(72)] string CurrentPassword, [Required(AllowEmptyStrings = true), MinLength(8), MaxLength(72)] string NewPassword);

