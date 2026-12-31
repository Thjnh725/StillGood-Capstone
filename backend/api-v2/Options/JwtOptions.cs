namespace StillGood.Api.V2.Options;

public sealed class JwtOptions
{
    public const string SectionName = "JwtOptions";
    public string SecretKey { get; set; } = "";
    public string Issuer { get; set; } = "";
    public string Audience { get; set; } = "";
    public int ExpiresInMinutes { get; set; } = 30;
}

