namespace StillGood.Api.V2.DTOs.FileUpload
{
    public class SasTokenResponse
    {
        public string SasToken { get; set; } = string.Empty;
        public string ContainerUri { get; set; } = string.Empty;
        public string SasUrl { get; set; } = string.Empty;
        public int ExpiresIn { get; set; }
        public long MaxFileSize { get; set; }
        public string[] AllowedMimeTypes { get; set; } = Array.Empty<string>();
    }
}
