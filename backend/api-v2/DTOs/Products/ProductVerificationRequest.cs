using System.ComponentModel.DataAnnotations;
namespace StillGood.Api.V2.DTOs.Products;

public sealed class ProductVerificationRequest
{
    [Required, MaxLength(100)]
    public string[] ProductIds { get; init; } = null!;
}
