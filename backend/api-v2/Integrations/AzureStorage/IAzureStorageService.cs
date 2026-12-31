using StillGood.Api.V2.DTOs.FileUpload;

namespace StillGood.Api.V2.Integrations.AzureStorage
{
    /// <summary>Handles Azure Blob Storage operations including SAS token generation</summary>
    public interface IAzureStorageService
    {
        /// <summary>Generate SAS token for uploading to specific container</summary>
        Task<SasTokenResponse> GenerateSasTokenAsync(string containerName, int expiresInMinutes = 30, string? blobName = null);

        /// <summary>Get blob URL after upload</summary>
        string GetBlobUrl(string containerName, string blobName);

        /// <summary>Validate if blob exists</summary>
        Task<bool> BlobExistsAsync(string containerName, string blobName);

        /// <summary>Delete blob from container</summary>
        Task<bool> DeleteBlobAsync(string containerName, string blobName);

        /// <summary>Generate unique blob name with GUID</summary>
        string GenerateUniqueBlobName(string fileExtension);
    }
}
