namespace StillGood.Api.V2.Integrations.AzureStorage;

public interface IAzureImageStorage
{
    string Provider { get; }
    Task<object> UploadImage(RequestActor actor, Stream inputStream, long length, CancellationToken ct, bool isPrivate = false);
    Task<Stream?> OpenRead(string key, CancellationToken ct);
    Task<string?> GetShortLivedReadUrl(string key, TimeSpan? lifetime = null, CancellationToken ct = default);
}
