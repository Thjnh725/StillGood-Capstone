using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Sas;
using StillGood.Api.V2.DTOs.FileUpload;

namespace StillGood.Api.V2.Integrations.AzureStorage;

public sealed class AzureStorageService(
    IConfiguration configuration, IHttpContextAccessor context, IHostEnvironment environment) : IAzureStorageService
{
    private const long MaxFileSize = 10 * 1024 * 1024;
    private readonly BlobServiceClient service = new(configuration.GetConnectionString("AzureStorage")
        ?? throw new InvalidOperationException("AzureStorage connection string is required."));
    private RequestActor Actor => CurrentUser.From(context.HttpContext?.User ?? new System.Security.Claims.ClaimsPrincipal());

    private void Validate(string container, string name)
    {
        Guard.Require(AzureStorageSettings.PublicContainers.Contains(container), "Private documents must use the authenticated private upload endpoint.");
        var actor = Actor;
        Guard.Require(actor.Id > 0, "Authentication required.", 401);
        // New public uploads are flat <guid>.<ext>; the owner-folder form is still accepted for blobs uploaded before.
        Guard.Require(AzureStorageSettings.IsFlatUploadName(name) || OwnedBy(actor, name), "The upload does not belong to this user.", 403);
    }

    private static bool OwnedBy(RequestActor actor, string name) =>
        AzureStorageSettings.ValidKey(name) && name.StartsWith($"{actor.Role.ToLowerInvariant()}/{actor.Id}/", StringComparison.Ordinal);

    public async Task<SasTokenResponse> GenerateSasTokenAsync(string containerName, int expiresInMinutes = 30, string? blobName = null)
    {
        Guard.Require(!string.IsNullOrWhiteSpace(blobName), "Generate a blob name before requesting its SAS.");
        Validate(containerName, blobName!);
        Guard.Require(expiresInMinutes is >= 1 and <= 30, "SAS lifetime must be between 1 and 30 minutes.");
        var container = service.GetBlobContainerClient(containerName);
        await container.CreateIfNotExistsAsync(); // Private is the default; never enable anonymous Blob access.
        var blob = container.GetBlobClient(blobName);
        Guard.Require(!(await blob.ExistsAsync()).Value, "This upload already exists. Generate a new name.", 409);
        var sas = new BlobSasBuilder
        {
            BlobContainerName = containerName, BlobName = blobName, Resource = "b",
            Protocol = SasProtocol.Https, ExpiresOn = DateTimeOffset.UtcNow.AddMinutes(expiresInMinutes)
        };
        sas.SetPermissions(BlobSasPermissions.Create);
        var url = blob.GenerateSasUri(sas);
        return new SasTokenResponse
        {
            SasToken = url.Query.TrimStart('?'), ContainerUri = container.Uri.AbsoluteUri,
            SasUrl = url.AbsoluteUri, ExpiresIn = expiresInMinutes * 60,
            MaxFileSize = MaxFileSize,
            AllowedMimeTypes = ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]
        };
    }

    public string GenerateUniqueBlobName(string fileExtension)
    {
        var extension = fileExtension.TrimStart('.').ToLowerInvariant();
        Guard.Require(new[] { "jpg", "jpeg", "png", "gif", "webp" }.Contains(extension), "Unsupported image extension.");
        if (extension == "jpeg") extension = "jpg";
        var actor = Actor;
        Guard.Require(actor.Id > 0, "Authentication required.", 401);
        var name = $"{Guid.NewGuid():N}.{extension}";
        Guard.Require(AzureStorageSettings.IsFlatUploadName(name), "Invalid upload name.");
        return name;
    }

    public string GetBlobUrl(string containerName, string blobName)
    {
        Validate(containerName, blobName);
        return $"{AzureStorageSettings.BaseUrl(configuration, environment)}/api/files/images/{containerName}/{blobName}";
    }

    public async Task<bool> BlobExistsAsync(string containerName, string blobName)
    {
        Validate(containerName, blobName);
        var blob = service.GetBlobContainerClient(containerName).GetBlobClient(blobName);
        try
        {
            var properties = (await blob.GetPropertiesAsync()).Value;
            Guard.Require(properties.ContentLength is > 0 and <= MaxFileSize, "Image must be at most 10 MB.");
            var download = (await blob.DownloadStreamingAsync()).Value;
            await using var input = download.Content;
            using var bytes = new MemoryStream();
            var buffer = new byte[81920];
            int count;
            while ((count = await input.ReadAsync(buffer)) != 0)
            {
                Guard.Require(bytes.Length + count <= MaxFileSize, "Image must be at most 10 MB.");
                bytes.Write(buffer, 0, count);
            }
            var (extension, mime, resourceType) = UploadSniffer.Sniff(bytes, bytes.Length);
            Guard.Require(resourceType == "image" && blobName.EndsWith('.' + extension, StringComparison.OrdinalIgnoreCase), "Image contents do not match its extension.");
            Guard.Require(properties.ContentType == mime || (mime == "image/jpeg" && properties.ContentType == "image/jpg"), "Image content type does not match its contents.");
            return true;
        }
        catch (RequestFailedException error) when (error.Status == 404) { return false; }
    }

    public async Task<bool> DeleteBlobAsync(string containerName, string blobName)
    {
        Validate(containerName, blobName);
        // Flat names carry no owner, so deleting one by name is not allowed here.
        Guard.Require(OwnedBy(Actor, blobName), "Only the uploader's own blobs can be deleted.", 403);
        return (await service.GetBlobContainerClient(containerName).GetBlobClient(blobName).DeleteIfExistsAsync()).Value;
    }
}
