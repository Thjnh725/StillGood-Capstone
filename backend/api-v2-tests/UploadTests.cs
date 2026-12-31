using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using StillGood.Api.V2.Controllers;
using StillGood.Api.V2.Exceptions;
using StillGood.Api.V2.Integrations.AzureStorage;
using StillGood.Api.V2.Security;

internal static class UploadTests
{
    private static void Check(bool condition, string name)
    {
        if (!condition) throw new Exception(name);
        Console.WriteLine($"PASS {name}");
    }

    private static void Reject(Action action, string name)
    {
        try { action(); }
        catch (ApiException) { Console.WriteLine($"PASS {name}"); return; }
        throw new Exception(name);
    }

    public static async Task Run()
    {
        byte[] png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0];
        using var shortReads = new ShortReads(png);
        var type = UploadSniffer.Sniff(shortReads, png.Length);
        Check(type.Mime == "image/png" && shortReads.Position == 0, "partial stream reads preserve header and full upload payload");
        using var gif = new MemoryStream("GIF89a\0\0\0\0\0\0"u8.ToArray());
        Check(UploadSniffer.Sniff(gif, gif.Length).Mime == "image/gif", "GIF supported for existing clients");
        using var fake = new MemoryStream("<script>fake image</script>"u8.ToArray());
        Reject(() => UploadSniffer.Sniff(fake, fake.Length), "reject renamed executable/text payload");
        Reject(() => UploadSniffer.Sniff(shortReads, png.Length + 1), "reject mismatched upload length");
        using var tooBig = new MemoryStream(new byte[10 * 1024 * 1024 + 1]);
        tooBig.Write(png);
        Reject(() => UploadSniffer.Sniff(tooBig, tooBig.Length), "reject images larger than 10 MB");

        var env = new TestEnvironment { ContentRootPath = Path.Combine(Path.GetTempPath(), "stillgood-upload-tests-" + Guid.NewGuid().ToString("N")) };
        Directory.CreateDirectory(env.ContentRootPath);
        try
        {
            var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Uploads:PublicBaseUrl"] = "http://localhost:5099"
            }).Build();
            var storage = new LocalImageStorage(config, env);
            using var input = new MemoryStream(png);
            var uploaded = JsonSerializer.SerializeToElement(await storage.UploadImage(new RequestActor(42, "Seller"), input, input.Length, default));
            var key = uploaded.GetProperty("blobName").GetString()!;
            Check(key.StartsWith("seller/42/") && AzureStorageSettings.ValidKey(key), "local and Azure use the same owner-scoped keys");
            Check(uploaded.GetProperty("url").GetString() == "http://localhost:5099/api/files/images/" + key, "local uploads use controlled image endpoint");
            await using var downloaded = await storage.OpenRead(key, default);
            using var copy = new MemoryStream();
            await downloaded!.CopyToAsync(copy);
            Check(copy.ToArray().SequenceEqual(png), "uploaded bytes survive round trip");
            Check(await storage.OpenRead("../appsettings.json", default) == null, "local storage rejects path traversal");
            Check(await storage.OpenRead("appsettings.json", default) == null, "local storage rejects non-media keys");
            var controller = new FilesController(storage, null!);
            Check(await controller.GetImage("../appsettings.json", null, default) is BadRequestObjectResult, "image route rejects invalid keys before database/storage access");
            var legacy = new string('a', 32) + ".png";
            await File.WriteAllBytesAsync(Path.Combine(env.ContentRootPath, "uploads", legacy), png);
            await using var legacyFile = await storage.OpenRead(legacy, default);
            Check(legacyFile != null, "legacy flat GUID development uploads remain readable");
            using var privateInput = new MemoryStream(png);
            var privateUpload = JsonSerializer.SerializeToElement(await storage.UploadImage(new RequestActor(42, "Seller"), privateInput, png.Length, default, true));
            var privateKey = privateUpload.GetProperty("blobName").GetString()!;
            Check(privateKey.StartsWith("private/seller/42/"), "sensitive uploads always have private namespace");
            controller.ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext() };
            Check(await controller.GetImage(privateKey, null, default) is UnauthorizedObjectResult, "unattached sensitive uploads cannot be read anonymously");
            Check(AzureStorageSettings.ValidKey("product-images/" + key), "proxy accepts valid container-scoped image keys");
            Check(!AzureStorageSettings.ValidKey("product-images/../../appsettings.json"), "container-scoped key cannot traverse storage");

            // Hybrid Image Delivery classification tests
            Check(AzureStorageSettings.IsSafePublicAsset("products/banh-mi-hoa-cuc.jpg"), "products/ is a safe public asset for CDN delivery");
            Check(AzureStorageSettings.IsSafePublicAsset("product-images/" + key), "product-images/ container is a safe public asset for CDN delivery");
            Check(!AzureStorageSettings.IsSafePublicAsset("private/" + key), "private/ is strictly forbidden from direct CDN delivery");
            Check(!AzureStorageSettings.IsSafePublicAsset("seller/42/10000000000000000000000000000001.jpg"), "ambiguous seller/ keys without container are not blindly trusted for direct delivery");
            Check(!AzureStorageSettings.IsSafePublicAsset("pod/42/10000000000000000000000000000001.jpg"), "POD keys forbidden from direct delivery");

            // Direct Delivery URL generation tests
            var cdnConfig = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Uploads:PublicBaseUrl"] = "http://localhost:5099",
                ["Uploads:DirectDelivery:Enabled"] = "true",
                ["Uploads:DirectDelivery:CdnBaseUrl"] = "https://cdn.stillgood.vn"
            }).Build();
            Check(AzureStorageSettings.GetDirectDeliveryUrl(cdnConfig, "products/banh-mi-hoa-cuc.jpg") == "https://cdn.stillgood.vn/products/banh-mi-hoa-cuc.jpg", "direct CDN URL generated for catalog products");
            Check(AzureStorageSettings.GetDirectDeliveryUrl(cdnConfig, "private/" + key) == null, "direct CDN URL rejected for private documents");
            Check(AzureStorageSettings.GetDirectDeliveryUrl(config, "products/banh-mi-hoa-cuc.jpg") == null, "direct CDN URL null when direct delivery disabled");

            // Controller 302 redirect vs proxy fallback tests
            var cdnController = new FilesController(storage, null!, cdnConfig)
            {
                ControllerContext = new ControllerContext { HttpContext = new Microsoft.AspNetCore.Http.DefaultHttpContext() }
            };
            var redirectResult = await cdnController.GetImage("products/banh-mi-hoa-cuc.jpg", null, default);
            Check(redirectResult is RedirectResult r && r.Url == "https://cdn.stillgood.vn/products/banh-mi-hoa-cuc.jpg", "public image 302 redirects to CDN when direct delivery enabled");
            Check(await cdnController.GetImage(privateKey, null, default) is UnauthorizedObjectResult, "private document still requires auth and never redirects even if CDN enabled");

            // Casing and traversal security tests
            Check(!AzureStorageSettings.IsSafePublicAsset("Private/" + key), "Private/ with capital P strictly forbidden from CDN delivery");
            Check(AzureStorageSettings.IsSafePublicAsset("PRODUCTS/banh-mi-hoa-cuc.jpg"), "PRODUCTS/ with capital P is recognized as public");
            Check(!AzureStorageSettings.ValidKey("products/../../secret.jpg"), "directory traversal in products key rejected");
            Check(!AzureStorageSettings.IsSafePublicAsset("products/../../secret.jpg"), "traversal key is never a safe public asset");
            Check(await cdnController.GetImage("Private/" + key, null, default) is UnauthorizedObjectResult, "casing bypass on private/ cannot bypass auth");

            // Fallback when Direct Delivery is disabled:
            var fallbackResult = await controller.GetImage(legacy, null, default);
            Check(fallbackResult is FileStreamResult, "fallback to streaming proxy when direct delivery is disabled");
            if (fallbackResult is FileStreamResult fs) await fs.FileStream.DisposeAsync();
        }
        finally { Directory.Delete(env.ContentRootPath, recursive: true); }
        await GitHubUploadTests.Run();
        Console.WriteLine("Upload regression tests passed; no SQL or Azure connection made.");
    }

    private sealed class ShortReads(byte[] bytes) : MemoryStream(bytes)
    {
        public override int Read(Span<byte> buffer) => base.Read(buffer[..Math.Min(buffer.Length, 2)]);
    }

    private sealed class TestEnvironment : IWebHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Development";
        public string ApplicationName { get; set; } = "UploadTests";
        public string WebRootPath { get; set; } = "";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
