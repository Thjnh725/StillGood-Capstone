using System.Text.RegularExpressions;
using Azure.Storage.Blobs;
using Microsoft.Data.SqlClient;

namespace StillGood.Api.V2.Integrations.AzureStorage;

public static class AzureStorageSettings
{
    public const string Account = "examplestorage";
    public const string Container = "stillgood-images";
    public static readonly string[] PublicContainers = ["store-images", "product-images", "variant-images", "review-images", "buyer-images"];

    private static readonly Regex UserUploadKeyRegex = new(
        @"\A(?:buyer|seller|admin|staff|shipper)/[1-9][0-9]*/[a-f0-9]{32}\.(?:jpg|png|gif|webp|mp4|webm)\z",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    // Public images (product/store/variant/review/buyer) are opaque flat names, e.g. product-images/<guid>.jpg: who owns
    // an image lives in the database, not in the path. Private documents keep the {role}/{id}/ owner folder.
    private static readonly Regex FlatUploadKeyRegex = new(
        @"\A[a-f0-9]{32}\.(?:jpg|png|gif|webp)\z",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    public static bool IsFlatUploadName(string name) => FlatUploadKeyRegex.IsMatch(name);

    private static readonly Regex CatalogKeyRegex = new(
        @"\Aproducts/(?:[0-9]+/)?(?:[a-f0-9\-]{36}|[a-zA-Z0-9_\-\.]{4,64})\.(?:jpg|png|webp)\z",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static readonly Regex ProofKeyRegex = new(
        @"\Apod/[1-9][0-9]*/[a-f0-9]{32}\.(?:jpg|png|webp)\z",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    public static BlobContainerClient Create(IConfiguration config)
    {
        var connection = config.GetConnectionString("AzureStorage");
        if (string.IsNullOrWhiteSpace(connection))
            throw new InvalidOperationException("Supply ConnectionStrings:AzureStorage using secrets or environment variables.");

        var service = new BlobServiceClient(connection);
        if (service.Uri.Host != $"{Account}.blob.core.windows.net" || service.Uri.Scheme != "https"
            || config["Uploads:Container"] is { Length: > 0 } container && container != Container)
            throw new InvalidOperationException("Azure Blob target must be the configured StillGood account and private container 'stillgood-images'.");

        return service.GetBlobContainerClient(Container);
    }

    public static string SqlConnection(IConfiguration config, IHostEnvironment? env = null)
    {
        var value = config.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(value))
            throw new InvalidOperationException("Supply ConnectionStrings:DefaultConnection using secrets or environment variables.");

        var sql = new SqlConnectionStringBuilder(value);
        var host = sql.DataSource.Trim();
        if (host.StartsWith("tcp:", StringComparison.OrdinalIgnoreCase)) host = host[4..];
        if (host.EndsWith(",1433")) host = host[..^5];

        var isAzureSql = host.EndsWith("database.windows.net", StringComparison.OrdinalIgnoreCase);
        if (!isAzureSql && env != null && !env.IsDevelopment())
            throw new InvalidOperationException("Production requires Azure SQL server 'sql-example.database.windows.net'.");

        if (isAzureSql)
        {
            if (!string.Equals(host, "sql-example.database.windows.net", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Unexpected StillGood SQL server. Expected sql-example.database.windows.net.");
            if (!string.Equals(sql.InitialCatalog, "sqldb-example", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("SQL requires database 'sqldb-example'.");
            if (sql.TrustServerCertificate)
                throw new InvalidOperationException("Azure SQL requires TrustServerCertificate=False.");
            if (sql.Encrypt == SqlConnectionEncryptOption.Optional)
                throw new InvalidOperationException("Azure SQL requires Encrypt=True.");
        }

        return sql.ConnectionString;
    }

    public static string BaseUrl(IConfiguration config, IHostEnvironment? env = null)
    {
        var raw = config["Uploads:PublicBaseUrl"];
        if (string.IsNullOrWhiteSpace(raw) && !string.IsNullOrWhiteSpace(config["RENDER_EXTERNAL_URL"]))
            raw = config["RENDER_EXTERNAL_URL"];
        if (string.IsNullOrWhiteSpace(raw) && !string.IsNullOrWhiteSpace(config["RENDER_EXTERNAL_URL"]))
            raw = config["RENDER_EXTERNAL_URL"];
        if (string.IsNullOrWhiteSpace(raw))
        {
            if (env != null && env.IsDevelopment()) return "http://localhost:5099";
            throw new InvalidOperationException("Configure Uploads:PublicBaseUrl with the stable HTTPS API origin.");
        }

        if (!Uri.TryCreate(raw, UriKind.Absolute, out var uri) || uri.Query.Length > 0 || uri.Fragment.Length > 0 || uri.UserInfo.Length > 0)
            throw new InvalidOperationException("Uploads:PublicBaseUrl must be a valid absolute API origin.");

        if (uri.Scheme != "https" && !(env != null && env.IsDevelopment() && uri.IsLoopback))
            throw new InvalidOperationException("Uploads:PublicBaseUrl must be an HTTPS origin outside local development.");

        return uri.AbsoluteUri.TrimEnd('/');
    }

    public static bool ValidKey(string key)
    {
        if (UserUploadKeyRegex.IsMatch(key) || CatalogKeyRegex.IsMatch(key) || ProofKeyRegex.IsMatch(key)) return true;
        if (key.StartsWith("private/", StringComparison.OrdinalIgnoreCase)) return UserUploadKeyRegex.IsMatch(key[8..]);
        var slash = key.IndexOf('/');
        if (slash <= 0 || !PublicContainers.Contains(key[..slash], StringComparer.OrdinalIgnoreCase)) return false;
        var rest = key[(slash + 1)..];
        return UserUploadKeyRegex.IsMatch(rest) || FlatUploadKeyRegex.IsMatch(rest);
    }

    public static bool IsProofKey(string key) =>
        ProofKeyRegex.IsMatch(key);

    // Existing development files used flat GUID names before role/id folders.
    public static bool IsLegacyLocalKey(string key) =>
        Regex.IsMatch(key, @"\A[a-f0-9]{32}\.(?:jpg|png|gif|webp|mp4|webm)\z", RegexOptions.IgnoreCase);

    // What to persist for an image field: our own image URL (any host, e.g. http://localhost:5099/api/files/images/<key>)
    // becomes the bare blob key so the host is never stored; external URLs (Lazada, Open Food Facts...) stay untouched.
    public static string? ToStoredImage(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        const string proxy = "api/files/images/";
        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https")
        {
            var path = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');
            if (path.StartsWith(proxy, StringComparison.OrdinalIgnoreCase) && ValidKey(path[proxy.Length..]))
                return path[proxy.Length..];
            return trimmed;
        }
        var relative = trimmed.TrimStart('/');
        return relative.StartsWith(proxy, StringComparison.OrdinalIgnoreCase) ? relative[proxy.Length..] : relative;
    }

    public static string ExtractBlobKey(string pathOrUrl)
    {
        if (string.IsNullOrWhiteSpace(pathOrUrl)) return string.Empty;
        var trimmed = pathOrUrl.Trim();
        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            var path = uri.AbsolutePath.TrimStart('/');
            if (path.StartsWith("api/files/images/", StringComparison.OrdinalIgnoreCase))
                return path["api/files/images/".Length..];
            if (path.StartsWith("stillgood-images/", StringComparison.OrdinalIgnoreCase))
                return path["stillgood-images/".Length..];
            return path;
        }
        return trimmed.TrimStart('/');
    }

    public static bool IsDirectDeliveryEnabled(IConfiguration config) =>
        config.GetValue<bool>("Uploads:DirectDelivery:Enabled");

    /// <summary>
    /// Evaluates whether a blob key is safely classified as a public asset eligible for direct CDN/Blob delivery.
    /// Never allows private documents (private/*), POD proofs (pod/*), or ambiguous/unverified keys.
    /// </summary>
    public static bool IsSafePublicAsset(string key)
    {
        if (string.IsNullOrWhiteSpace(key)) return false;
        var normalized = key.TrimStart('/');
        if (normalized.StartsWith("private/", StringComparison.OrdinalIgnoreCase)) return false;
        if (IsProofKey(normalized) || normalized.StartsWith("pod/", StringComparison.OrdinalIgnoreCase)) return false;
        if (!ValidKey(normalized)) return false;

        // Catalog products are inherently public
        if (normalized.StartsWith("products/", StringComparison.OrdinalIgnoreCase)) return true;

        // User uploads inside explicitly public containers (store-images, product-images, variant-images, review-images, buyer-images)
        var slash = normalized.IndexOf('/');
        if (slash > 0 && PublicContainers.Contains(normalized[..slash], StringComparer.OrdinalIgnoreCase)) return true;

        return false;
    }

    /// <summary>
    /// Generates a direct delivery URL (via CDN or public blob origin) for a safe public asset if Direct Delivery is enabled.
    /// Returns null if disabled, unconfigured, or if the asset is not safely public.
    /// </summary>
    public static string? GetDirectDeliveryUrl(IConfiguration config, string key)
    {
        if (!IsDirectDeliveryEnabled(config) || !IsSafePublicAsset(key)) return null;

        var cleanKey = key.TrimStart('/');
        var cdnBase = config["Uploads:DirectDelivery:CdnBaseUrl"]?.TrimEnd('/');
        if (!string.IsNullOrWhiteSpace(cdnBase))
        {
            return $"{cdnBase}/{cleanKey}";
        }

        var blobBase = config["Uploads:DirectDelivery:PublicBlobBaseUrl"]?.TrimEnd('/');
        if (!string.IsNullOrWhiteSpace(blobBase))
        {
            var slash = cleanKey.IndexOf('/');
            if (slash > 0 && PublicContainers.Contains(cleanKey[..slash], StringComparer.OrdinalIgnoreCase))
            {
                return $"{blobBase}/{cleanKey}";
            }

            var publicContainer = config["Uploads:DirectDelivery:PublicContainer"]?.Trim('/') ?? "product-images";
            return $"{blobBase}/{publicContainer}/{cleanKey}";
        }

        return null;
    }
}
