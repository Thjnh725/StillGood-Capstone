namespace StillGood.Api.V2.Integrations.AzureStorage;

// Decides from the file's own first bytes (never its name or declared type) whether an upload is an accepted
// image/video, and enforces the size limits. Shared by the cloud and the local-disk storage.
public static class UploadSniffer
{
    public static (string Extension, string Mime, string ResourceType) Sniff(Stream input, long length)
    {
        Guard.Require(length > 0, "File must not be empty.");
        Guard.Require(input.CanRead && input.CanSeek, "Upload stream must be readable and seekable.");
        Guard.Require(input.Length == length, "Upload length does not match the file.");
        input.Position = 0;
        var header = new byte[12];
        var count = input.ReadAtLeast(header, header.Length, throwOnEndOfStream: false);
        input.Position = 0;
        var (extension, mime, resourceType) = count >= 8 && header.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) ? ("png", "image/png", "image")
            : count >= 3 && header[0] == 255 && header[1] == 216 && header[2] == 255 ? ("jpg", "image/jpeg", "image")
            : count >= 12 && System.Text.Encoding.ASCII.GetString(header, 0, 4) == "RIFF" && System.Text.Encoding.ASCII.GetString(header, 8, 4) == "WEBP" ? ("webp", "image/webp", "image")
            : count >= 6 && (System.Text.Encoding.ASCII.GetString(header, 0, 6) is "GIF87a" or "GIF89a") ? ("gif", "image/gif", "image")
            : count >= 8 && System.Text.Encoding.ASCII.GetString(header, 4, 4) == "ftyp" ? ("mp4", "video/mp4", "video")
            : count >= 4 && header[0] == 0x1A && header[1] == 0x45 && header[2] == 0xDF && header[3] == 0xA3 ? ("webm", "video/webm", "video")
            : ("", "", "");
        Guard.Require(extension.Length > 0, "Only JPEG, PNG, GIF, WebP images or MP4/WebM videos are accepted.");
        var maxBytes = resourceType == "video" ? 30 * 1024 * 1024 : 10 * 1024 * 1024;
        Guard.Require(length <= maxBytes, resourceType == "video" ? "Video must be at most 30 MB." : "Image must be at most 10 MB.");
        return (extension, mime, resourceType);
    }
}
