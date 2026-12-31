import { env } from '@/core/config/env';

/**
 * Ảnh trong V2 có thể là URL tuyệt đối (Cloudinary/Azure) hoặc khóa tương đối do API phục vụ
 * qua /api/files/images/{key}. Khóa tương đối được nối với base URL của API V2.
 */
export function resolveImageUrl(src?: string | null, apiUrl: string = env.apiUrl): string | undefined {
  const value = src?.trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value;
  const key = value.replace(/^\/+/, '');
  if (key.startsWith('api/files/images/') || key.startsWith('uploads/')) return `${apiUrl}/${key}`;
  return `${apiUrl}/api/files/images/${key}`;
}

