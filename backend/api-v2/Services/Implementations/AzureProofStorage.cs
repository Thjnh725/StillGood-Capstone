using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using StillGood.Api.V2.Integrations.AzureStorage;

namespace StillGood.Api.V2.Services.Implementations;

public sealed class AzureProofStorage(BlobContainerClient container) : IProofStorage
{
    public string Provider => "AZURE";

    private static void Validate(string key)
    {
        if (!AzureStorageSettings.IsProofKey(key))
            throw new InvalidOperationException("Invalid proof key.");
    }

    public async Task Save(string key, byte[] content, CancellationToken ct)
    {
        Validate(key);
        var mime = key.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) ? "image/jpeg"
                 : key.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" : "image/webp";
        await container.GetBlobClient(key).UploadAsync(new MemoryStream(content, writable: false),
            new BlobUploadOptions { HttpHeaders = new BlobHttpHeaders { ContentType = mime } }, ct);
    }

    public async Task<Stream?> Open(string key, CancellationToken ct)
    {
        Validate(key);
        try
        {
            var response = await container.GetBlobClient(key).DownloadStreamingAsync(cancellationToken: ct);
            return response.Value.Content;
        }
        catch (RequestFailedException e) when (e.Status == 404)
        {
            return null;
        }
    }
}
