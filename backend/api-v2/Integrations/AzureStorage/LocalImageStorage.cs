namespace StillGood.Api.V2.Integrations.AzureStorage;

// DEVELOPMENT ONLY. Used when the API runs in Development with no ConnectionStrings:AzureStorage, so a developer
// can attach photos/videos without a cloud account. Files go to api-v2/uploads (git-ignored) and are served from
// the same authorized /api/files/images endpoint as Azure. Never registered outside Development.
public sealed class LocalImageStorage(IConfiguration configuration, IWebHostEnvironment environment) : IAzureImageStorage
{
    public string Provider => "LOCAL";

    private string UploadsFolder => Path.Combine(environment.ContentRootPath, "uploads");

    public async Task<object> UploadImage(RequestActor actor, Stream inputStream, long length, CancellationToken ct, bool isPrivate = false)
    {
        var (extension, mime, resourceType) = UploadSniffer.Sniff(inputStream, length);
        var name = $"{actor.Role.ToLowerInvariant()}/{actor.Id}/{Guid.NewGuid():N}.{extension}";
        if (isPrivate) name = "private/" + name;
        Guard.Require(AzureStorageSettings.ValidKey(name), "Invalid upload owner.");
        var folder = Path.GetDirectoryName(Path.Combine(UploadsFolder, name))!;
        Directory.CreateDirectory(folder);
        await using (var file = File.Create(Path.Combine(UploadsFolder, name)))
            await inputStream.CopyToAsync(file, ct);
        var baseUrl = AzureStorageSettings.BaseUrl(configuration, environment);
        return new
        {
            url = $"{baseUrl}/api/files/images/{name}",
            blobName = name,
            contentType = mime,
            resourceType,
            size = length
        };
    }

    public Task<Stream?> OpenRead(string key, CancellationToken ct)
    {
        if (!AzureStorageSettings.ValidKey(key) && !AzureStorageSettings.IsLegacyLocalKey(key))
            return Task.FromResult<Stream?>(null);
        var safeKey = key.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        var full = Path.GetFullPath(Path.Combine(UploadsFolder, safeKey));
        if (!full.StartsWith(UploadsFolder + Path.DirectorySeparatorChar, StringComparison.Ordinal) && full != UploadsFolder)
            return Task.FromResult<Stream?>(null);

        if (!File.Exists(full))
            return Task.FromResult<Stream?>(null);

        return Task.FromResult<Stream?>(new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.Read));
    }

    public Task<string?> GetShortLivedReadUrl(string key, TimeSpan? lifetime = null, CancellationToken ct = default)
    {
        var baseUrl = AzureStorageSettings.BaseUrl(configuration, environment);
        return Task.FromResult<string?>($"{baseUrl}/api/files/images/{key.TrimStart('/')}");
    }
}
