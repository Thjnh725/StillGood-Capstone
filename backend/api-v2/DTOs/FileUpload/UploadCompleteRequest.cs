namespace StillGood.Api.V2.DTOs.FileUpload
{
    public class UploadCompleteRequest
    {
        public string ContainerName { get; set; } = string.Empty;
        public string BlobName { get; set; } = string.Empty;
    }
}
