using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace StillGood.Api.V2.Models;

[Table("AuthSession", Schema = "dbo")]
public sealed class AuthSession
{
    [Key] public Guid Id { get; set; }
    public int UserId { get; set; }
    [MaxLength(20)] public string Role { get; set; } = "";
    [MaxLength(200)] public string Username { get; set; } = "";
    [MaxLength(500)] public string FullName { get; set; } = "";
    [MaxLength(500)] public string? Email { get; set; }
    [MaxLength(64)] public string TokenHash { get; set; } = "";
    [MaxLength(2000)] public string TokenEnvelope { get; set; } = "";
    [MaxLength(64)] public string? PreviousHash { get; set; }
    public DateTime? PreviousUntil { get; set; }
    public DateTime AuthenticatedAt { get; set; }
    public DateTime LastUsedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public bool RememberMe { get; set; }
    public bool Revoked { get; set; }
}
