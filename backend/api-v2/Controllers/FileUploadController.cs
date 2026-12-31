using StillGood.Api.V2.DTOs.FileUpload;
using StillGood.Api.V2.Integrations.AzureStorage;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace StillGood.Api.V2.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class FileUploadController : ControllerBase
    {
        private readonly IAzureStorageService _azureStorageService;

        public FileUploadController(IAzureStorageService azureStorageService)
        {
            _azureStorageService = azureStorageService;
        }

        /// <summary>Get SAS token for uploading store image</summary>
        [HttpGet("sas-token/store-images")]
        public async Task<IActionResult> GetStoreSasToken([FromQuery] int expiresInMinutes = 30, [FromQuery] string? blobName = null)
        {
            try
            {
                var sasToken = await _azureStorageService.GenerateSasTokenAsync("store-images", expiresInMinutes, blobName);
                return Ok(sasToken);
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Get SAS token for uploading product image</summary>
        [HttpGet("sas-token/product-images")]
        public async Task<IActionResult> GetProductSasToken([FromQuery] int expiresInMinutes = 30, [FromQuery] string? blobName = null)
        {
            try
            {
                var sasToken = await _azureStorageService.GenerateSasTokenAsync("product-images", expiresInMinutes, blobName);
                return Ok(sasToken);
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Get SAS token for uploading product variant image</summary>
        [HttpGet("sas-token/variant-images")]
        public async Task<IActionResult> GetVariantSasToken([FromQuery] int expiresInMinutes = 30, [FromQuery] string? blobName = null)
        {
            try
            {
                var sasToken = await _azureStorageService.GenerateSasTokenAsync("variant-images", expiresInMinutes, blobName);
                return Ok(sasToken);
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Get SAS token for uploading review image</summary>
        [HttpGet("sas-token/review-images")]
        public async Task<IActionResult> GetReviewSasToken([FromQuery] int expiresInMinutes = 30, [FromQuery] string? blobName = null)
        {
            try
            {
                var sasToken = await _azureStorageService.GenerateSasTokenAsync("review-images", expiresInMinutes, blobName);
                return Ok(sasToken);
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Get SAS token for uploading complaint image</summary>
        [HttpGet("sas-token/complaint-images")]
        public async Task<IActionResult> GetComplaintSasToken([FromQuery] int expiresInMinutes = 30, [FromQuery] string? blobName = null)
        {
            try
            {
                var sasToken = await _azureStorageService.GenerateSasTokenAsync("complaint-images", expiresInMinutes, blobName);
                return Ok(sasToken);
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Get SAS token for uploading buyer profile image</summary>
        [HttpGet("sas-token/buyer-images")]
        public async Task<IActionResult> GetBuyerSasToken([FromQuery] int expiresInMinutes = 30, [FromQuery] string? blobName = null)
        {
            try
            {
                var sasToken = await _azureStorageService.GenerateSasTokenAsync("buyer-images", expiresInMinutes, blobName);
                return Ok(sasToken);
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Generate unique blob name with GUID</summary>
        [HttpPost("generate-blob-name")]
        public IActionResult GenerateUniqueBlobName([FromQuery] string fileExtension)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(fileExtension))
                    return BadRequest(new { message = "File extension is required" });

                var blobName = _azureStorageService.GenerateUniqueBlobName(fileExtension);
                return Ok(new { blobName });
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        /// <summary>Verify blob upload completion and get blob URL</summary>
        [HttpPost("verify-upload")]
        public async Task<IActionResult> VerifyUpload([FromBody] UploadCompleteRequest request)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(request.ContainerName) || string.IsNullOrWhiteSpace(request.BlobName))
                    return BadRequest(new { message = "ContainerName and BlobName are required" });

                var exists = await _azureStorageService.BlobExistsAsync(request.ContainerName, request.BlobName);
                if (!exists)
                    return NotFound(new { message = "Blob not found. Upload may have failed." });

                var blobUrl = _azureStorageService.GetBlobUrl(request.ContainerName, request.BlobName);
                return Ok(new { blobUrl, blobName = request.BlobName });
            }
            catch (ApiException ex)
            {
                return StatusCode(ex.Status, new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }
    }
}
