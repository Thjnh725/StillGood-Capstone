const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const videoTypes = ["video/mp4", "video/webm"];

export function validateEvidence(files: { type: string; size: number }[]) {
  if (files.length > 5) throw new Error("Mỗi lần gửi tối đa 5 tệp.");
  if (
    files.some((file) => {
      if (file.size <= 0) return true;
      if (imageTypes.includes(file.type)) return file.size > 10 * 1024 * 1024;
      if (videoTypes.includes(file.type)) return file.size > 30 * 1024 * 1024;
      return true;
    })
  )
    throw new Error(
      "Tệp cần là ảnh JPEG/PNG/WebP (tối đa 10 MB) hoặc video MP4/WebM (tối đa 30 MB).",
    );
}
