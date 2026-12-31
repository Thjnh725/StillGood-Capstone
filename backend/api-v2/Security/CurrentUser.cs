using System.Security.Claims;
namespace StillGood.Api.V2.Security;

public static class CurrentUser
{
    public static RequestActor From(ClaimsPrincipal user)
    {
        if (user.Identity?.IsAuthenticated != true)
            return new RequestActor(0, "Anonymous");
        var rawId = user.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? user.FindFirst("sub")?.Value;
        if (!int.TryParse(rawId, out var id))
            throw new ApiException(401, "Invalid identity.");
        DateTime? expiry = long.TryParse(user.FindFirst("exp")?.Value, out var timestamp)
            ? DateTimeOffset.FromUnixTimeSeconds(timestamp).UtcDateTime : null;
        return new RequestActor(id, user.FindFirst(ClaimTypes.Role)?.Value ?? "", user.FindFirst("jti")?.Value, expiry);
    }
}

