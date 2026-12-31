export type UploadContainer =
  | "store-images"
  | "product-images"
  | "variant-images"
  | "review-images"
  | "complaint-images"
  | "buyer-images";

type ApiRequest = (path: string, options?: RequestInit) => Promise<unknown>;
const imageTypes: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  gif: "image/gif", webp: "image/webp",
};
const object = (value: unknown): Record<string, unknown> =>
  value != null && typeof value === "object" ? value as Record<string, unknown> : {};

export async function uploadToAzure(
  file: File,
  container: UploadContainer,
  api: ApiRequest,
): Promise<string> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = file.type === "image/jpg" ? "image/jpeg" : file.type || imageTypes[extension];
  if (!imageTypes[extension] || !Object.values(imageTypes).includes(mime))
    throw new Error("Chỉ hỗ trợ ảnh JPEG, PNG, GIF hoặc WebP.");
  if (!file.size || file.size > 10 * 1024 * 1024)
    throw new Error("Ảnh phải có dữ liệu và không vượt quá 10 MB.");

  const generated = object(await api(
    `/api/FileUpload/generate-blob-name?fileExtension=${encodeURIComponent(`.${extension}`)}`,
    { method: "POST" },
  ));
  const blobName = String(generated.blobName || "");
  if (!/^(?:(?:buyer|seller|admin|staff)\/[1-9][0-9]*\/)?[a-f0-9]{32}\.(?:jpg|png|gif|webp)$/i.test(blobName))
    throw new Error("Máy chủ không trả về tên ảnh hợp lệ.");
  const sas = object(await api(`/api/FileUpload/sas-token/${container}?expiresInMinutes=30&blobName=${encodeURIComponent(blobName)}`));
  const maxSize = Number(sas.maxFileSize);
  if (maxSize > 0 && file.size > maxSize)
    throw new Error("Ảnh vượt quá giới hạn dung lượng của máy chủ.");
  if (Array.isArray(sas.allowedMimeTypes) && sas.allowedMimeTypes.length && !sas.allowedMimeTypes.includes(mime))
    throw new Error("Máy chủ không hỗ trợ định dạng ảnh này.");
  const base = String(sas.containerUri || String(sas.sasUrl || "").split("?")[0]).replace(/\/$/, "");
  let origin: URL;
  try { origin = new URL(base); }
  catch { throw new Error("Máy chủ không trả về địa chỉ Azure hợp lệ."); }
  if (origin.protocol !== "https:" || !origin.hostname.endsWith(".blob.core.windows.net")
      || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== `/${container}`)
    throw new Error("Máy chủ không trả về địa chỉ Azure hợp lệ.");
  const token = String(sas.sasToken || String(sas.sasUrl || "").split("?").slice(1).join("?")).replace(/^\?/, "");
  if (!token) throw new Error("Máy chủ không trả về SAS upload.");

  let response: Response;
  try {
    response = await fetch(`${base}/${blobName.split('/').map(encodeURIComponent).join('/')}?${token}`, {
      method: "PUT", body: file,
      headers: { "x-ms-blob-type": "BlockBlob", "Content-Type": mime },
      credentials: "omit", redirect: "error", signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new Error("Không tải được ảnh lên Azure. Vui lòng kiểm tra kết nối và thử lại.");
  }
  if (!response.ok) throw new Error(`Azure từ chối tải ảnh (${response.status}). Vui lòng thử lại.`);
  const verified = object(await api("/api/FileUpload/verify-upload", {
    method: "POST", body: JSON.stringify({ containerName: container, blobName }),
  }));
  const url = String(verified.blobUrl || "");
  if (!url.endsWith(`/api/files/images/${container}/${blobName}`) || !/^https?:\/\//.test(url))
    throw new Error("Máy chủ không xác nhận đúng URL ảnh vừa tải lên.");
  return url;
}
