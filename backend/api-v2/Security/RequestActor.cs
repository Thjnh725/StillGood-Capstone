namespace StillGood.Api.V2.Security;

public sealed record RequestActor(int Id, string Role, string? TokenId = null, DateTime? TokenExpiresAt = null)
{
    public bool IsInRole(string role) => Role == role;
}

