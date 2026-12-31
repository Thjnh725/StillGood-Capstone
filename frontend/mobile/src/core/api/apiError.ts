import { isAxiosError } from 'axios';

/** Lỗi đã chuẩn hóa. UI chỉ làm việc với lớp này, không đụng AxiosError. */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;
  /** Lỗi theo từng trường (ASP.NET ModelState), khóa là tên trường viết thường chữ đầu. */
  readonly fields: Record<string, string>;
  readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    options: { code?: string; retryAfterSeconds?: number; fields?: Record<string, string>; details?: unknown } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.fields = options.fields ?? {};
    this.details = options.details;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
  get isUnauthorized(): boolean {
    return this.status === 401;
  }
}

const FALLBACK: Record<number, string> = {
  0: 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.',
  400: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  401: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu yêu cầu.',
  409: 'Dữ liệu đã thay đổi hoặc xung đột. Vui lòng tải lại và thử lại.',
  422: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  429: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
};

function lowerFirst(value: string): string {
  return value.charAt(0).toLowerCase() + value.slice(1);
}

type Body = {
  message?: unknown;
  code?: unknown;
  retryAfterSeconds?: unknown;
  title?: unknown;
  errors?: unknown;
};

function fieldsFrom(errors: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (errors && typeof errors === 'object') {
    for (const [key, value] of Object.entries(errors as Record<string, unknown>)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first === 'string' && first) out[lowerFirst(key)] = first;
    }
  }
  return out;
}

/**
 * V2 trả lỗi nghiệp vụ dạng { message, code, retryAfterSeconds } (ExceptionMiddleware)
 * và lỗi validate DTO dạng ProblemDetails { title, errors: { Field: [msg] } }.
 */
export function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const body = (error.response?.data ?? {}) as Body;
    const fields = fieldsFrom(body.errors);
    const message =
      (typeof body.message === 'string' && body.message) ||
      Object.values(fields)[0] ||
      (error.code === 'ECONNABORTED' ? 'Máy chủ phản hồi quá chậm. Vui lòng thử lại.' : '') ||
      FALLBACK[status] ||
      (status >= 500 ? 'Máy chủ gặp lỗi. Vui lòng thử lại sau.' : 'Đã xảy ra lỗi. Vui lòng thử lại.');
    const retryHeader = Number(error.response?.headers?.['retry-after']);
    const retry =
      typeof body.retryAfterSeconds === 'number'
        ? body.retryAfterSeconds
        : Number.isFinite(retryHeader)
          ? retryHeader
          : undefined;
    return new ApiError(message, status, {
      code: typeof body.code === 'string' ? body.code : undefined,
      retryAfterSeconds: retry,
      fields,
      details: (body as Record<string, unknown>).details,
    });
  }
  return new ApiError(error instanceof Error ? error.message : 'Đã xảy ra lỗi không xác định.', 0);
}
