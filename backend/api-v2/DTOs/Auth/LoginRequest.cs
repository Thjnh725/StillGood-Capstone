using System.ComponentModel.DataAnnotations;
using StillGood.Api.V2.Security;
namespace StillGood.Api.V2.DTOs.Auth;

public sealed record LoginRequest([Username] string Username, [Required(AllowEmptyStrings = true), MinLength(1), MaxLength(72)] string Password, bool RememberMe = false);

