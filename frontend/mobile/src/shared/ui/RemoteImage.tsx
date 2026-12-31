import { Image } from 'expo-image';
import type { StyleProp, ImageStyle } from 'react-native';

import { env } from '@/core/config/env';

import { colors } from '../theme/tokens';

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

export function RemoteImage({ src, style }: { src?: string | null; style?: StyleProp<ImageStyle> }) {
  return (
    <Image
      source={resolveImageUrl(src)}
      style={[{ backgroundColor: colors.surface2 }, style]}
      contentFit="cover"
      transition={150}
    />
  );
}
