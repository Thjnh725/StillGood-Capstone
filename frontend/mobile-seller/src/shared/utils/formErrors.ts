import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ApiError } from '@/core/api/apiError';

/** Gắn lỗi theo trường từ API vào form. Trả về thông báo chung nếu không có trường nào khớp. */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  known: readonly string[],
): string | null {
  if (!(error instanceof ApiError)) return 'Đã xảy ra lỗi. Vui lòng thử lại.';
  let matched = false;
  for (const [field, message] of Object.entries(error.fields)) {
    if (known.includes(field)) {
      setError(field as Path<T>, { message });
      matched = true;
    }
  }
  return matched ? null : error.message;
}
