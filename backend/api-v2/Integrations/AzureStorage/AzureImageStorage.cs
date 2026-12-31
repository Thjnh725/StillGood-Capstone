using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Sas;

namespace StillGood.Api.V2.Integrations.AzureStorage;

public sealed class AzureImageStorage(IConfiguration configuration, BlobContainerClient container, IHostEnvironment env) : IAzureImageStorage
{
    public string Provider => "AZURE";

    public async Task<object> UploadImage(RequestActor actor, Stream inputStream, long length, CancellationToken ct, bool isPrivate = false)
    {
        Guard.Require(length > 0, "File must not be empty.");
        var input = inputStream;
        var (extension, mime, resourceType) = UploadSniffer.Sniff(input, length);
        // Container must already exist; never grant container-wide delete or write SAS.
        var name = $"{actor.Role.ToLowerInvariant()}/{actor.Id}/{Guid.NewGuid():N}.{extension}";
        if (isPrivate) name = "private/" + name;
        Guard.Require(AzureStorageSettings.ValidKey(name), "Invalid upload owner.");
        var blob = container.GetBlobClient(name);
        await blob.UploadAsync(input, new BlobUploadOptions { HttpHeaders = new BlobHttpHeaders { ContentType = mime } }, ct);
        return new
        {
            url = $"{AzureStorageSettings.BaseUrl(configuration, env)}/api/files/images/{name}",
            blobName = name,
            contentType = mime,
            resourceType,
            size = length
        };
    }

    public async Task<Stream?> OpenRead(string key, CancellationToken ct)
    {
        Guard.Require(AzureStorageSettings.ValidKey(key), "Invalid blob key.");
        try
        {
            var blob = ResolveBlob(key);
            var response = await blob.DownloadStreamingAsync(cancellationToken: ct);
            return response.Value.Content;
        }
        catch (RequestFailedException e) when (e.Status == 404)
        {
            return null;
        }
    }

    public Task<string?> GetShortLivedReadUrl(string key, TimeSpan? lifetime = null, CancellationToken ct = default)
    {
        Guard.Require(AzureStorageSettings.ValidKey(key), "Invalid blob key.");
        if (container.CanGenerateSasUri)
        {
            var blob = ResolveBlob(key);
            var sas = new BlobSasBuilder
            {
                BlobContainerName = blob.BlobContainerName,
                BlobName = blob.Name,
                Resource = "b", // Single blob only — NEVER container-wide ("c")
                Protocol = SasProtocol.Https,
                ExpiresOn = DateTimeOffset.UtcNow.Add(lifetime ?? TimeSpan.FromHours(1))
            };
            sas.SetPermissions(BlobSasPermissions.Read);
            return Task.FromResult<string?>(blob.GenerateSasUri(sas).AbsoluteUri);
        }

        var baseUrl = AzureStorageSettings.BaseUrl(configuration, env);
        return Task.FromResult<string?>($"{baseUrl}/api/files/images/{key}");
    }

    private BlobClient ResolveBlob(string key)
    {
        var slash = key.IndexOf('/');
        if (slash > 0 && AzureStorageSettings.PublicContainers.Contains(key[..slash]))
            return new BlobServiceClient(configuration.GetConnectionString("AzureStorage"))
                .GetBlobContainerClient(key[..slash]).GetBlobClient(key[(slash + 1)..]);
        return container.GetBlobClient(key);
    }
}
