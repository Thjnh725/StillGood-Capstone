using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.DTOs.FileUpload;
using StillGood.Api.V2.Integrations.AzureStorage;

internal static class GitHubUploadTests
{
    private static void Check(bool condition, string name)
    {
        if (!condition) throw new Exception(name);
        Console.WriteLine($"PASS {name}");
    }

    public static async Task Run()
    {
        Check(Attribute.IsDefined(typeof(FileUploadController), typeof(AuthorizeAttribute)), "GitHub upload endpoints require authentication");
        var fake = new FakeStorage();
        var controller = new FileUploadController(fake);
        var endpoints = new[] {
            ("store-images", (Func<Task<IActionResult>>)(() => controller.GetStoreSasToken())),
            ("product-images", () => controller.GetProductSasToken()),
            ("variant-images", () => controller.GetVariantSasToken()),
            ("review-images", () => controller.GetReviewSasToken()),
            ("complaint-images", () => controller.GetComplaintSasToken()),
            ("buyer-images", () => controller.GetBuyerSasToken())
        };
        foreach (var (container, action) in endpoints)
        {
            var result = (OkObjectResult)await action();
            Check(fake.Container == container && result.Value is SasTokenResponse { ExpiresIn: 1800, MaxFileSize: 10485760 }, $"GitHub SAS contract for {container}");
        }
        Check(await controller.VerifyUpload(new UploadCompleteRequest()) is BadRequestObjectResult, "verify-upload rejects missing identifiers");
        Check(await controller.VerifyUpload(new UploadCompleteRequest { ContainerName = "product-images", BlobName = "missing.png" }) is NotFoundObjectResult, "verify-upload reports missing Azure blob");
        fake.Exists = true;
        var verified = (OkObjectResult)await controller.VerifyUpload(new UploadCompleteRequest { ContainerName = "product-images", BlobName = "image.png" });
        var json = System.Text.Json.JsonSerializer.SerializeToElement(verified.Value);
        Check(json.GetProperty("blobUrl").GetString() == "https://test.blob.core.windows.net/product-images/image.png", "verify-upload returns permanent raw blob URL");

        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["Uploads:PublicBaseUrl"] = "http://localhost:5099",
            ["ConnectionStrings:AzureStorage"] = "DefaultEndpointsProtocol=https;AccountName=offlineuploadtest;AccountKey=" + Convert.ToBase64String(new byte[32]) + ";EndpointSuffix=core.windows.net"
        }).Build();
        var service = new AzureStorageService(configuration, new Microsoft.AspNetCore.Http.HttpContextAccessor { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext { User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(new[] { new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, "42"), new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Role, "Seller") }, "test")) } }, new Microsoft.Extensions.Hosting.Internal.HostingEnvironment { EnvironmentName = "Development" });
        var name = service.GenerateUniqueBlobName("png");
        Check(name.EndsWith(".png") && !name.Contains('/') && Guid.TryParse(name[..^4], out _) && AzureStorageSettings.ValidKey($"product-images/{name}"), "public image names are flat random ids valid under a public container");
        Check(!AzureStorageSettings.ValidKey(name) && !AzureStorageSettings.ValidKey($"private-docs/{name}"), "flat names are only valid under a public container");
        Check(service.GetBlobUrl("product-images", "seller/42/" + name) == $"http://localhost:5099/api/files/images/product-images/seller/42/{name}", "owner-folder names of the same user stay accepted");
        Check(service.GetBlobUrl("product-images", name) == $"http://localhost:5099/api/files/images/product-images/{name}", "image URL uses permanent API proxy rather than exposing private Blob");
        var storedKey = $"product-images/{name}";
        Check(AzureStorageSettings.ToStoredImage(service.GetBlobUrl("product-images", name)) == storedKey, "stored image drops the API host and keeps only the blob key");
        Check(AzureStorageSettings.ToStoredImage("/api/files/images/" + storedKey) == storedKey && AzureStorageSettings.ToStoredImage(storedKey) == storedKey, "stored image is idempotent for keys and proxy paths");
        Check(AzureStorageSettings.ToStoredImage("https://img.lazcdn.com/g/p/a.jpg") == "https://img.lazcdn.com/g/p/a.jpg", "external image URLs are kept as-is");
        Check(AzureStorageSettings.ToStoredImage("  ") == null, "blank image becomes null");
        foreach (var operation in new Func<Task>[] {
            () => service.GenerateSasTokenAsync("complaint-images", 30, name),
            () => service.GenerateSasTokenAsync("product-images", 30, "seller/99/" + name.Split('/')[^1]),
            () => service.GenerateSasTokenAsync("product-images", 31, name),
            () => service.GenerateSasTokenAsync("product-images")
        }) {
            var rejected = false;
            try { await operation(); } catch (StillGood.Api.V2.Exceptions.ApiException) { rejected = true; }
            Check(rejected, "invalid/private/cross-owner SAS rejected before network access");
        }
    }

    private sealed class FakeStorage : IAzureStorageService
    {
        public string? Container { get; private set; }
        public bool Exists { get; set; }
        public Task<SasTokenResponse> GenerateSasTokenAsync(string containerName, int expiresInMinutes = 30, string? blobName = null)
        {
            Container = containerName;
            return Task.FromResult(new SasTokenResponse { ExpiresIn = expiresInMinutes * 60, MaxFileSize = 10 * 1024 * 1024 });
        }
        public string GenerateUniqueBlobName(string extension) => Guid.NewGuid() + extension;
        public string GetBlobUrl(string container, string name) => $"https://test.blob.core.windows.net/{container}/{name}";
        public Task<bool> BlobExistsAsync(string container, string name) => Task.FromResult(Exists);
        public Task<bool> DeleteBlobAsync(string container, string name) => Task.FromResult(true);
    }
}
