import { create, isAxiosError, type AxiosInstance, type AxiosRequestConfig } from 'axios';

import { env } from '../config/env';
import { normalizeError } from './apiError';

type AuthBridge = {
  getToken: () => string | null;
  /** Gọi khi API trả 401 trên request đã gắn token (V2 không có refresh token). */
  onUnauthorized: () => void;
};

let bridge: AuthBridge = { getToken: () => null, onUnauthorized: () => undefined };

/** Nối HTTP client với session store mà không tạo vòng phụ thuộc core/api ↔ core/auth. */
export function configureAuthBridge(next: AuthBridge): void {
  bridge = next;
}

export function createHttpClient(baseURL: string = env.apiUrl): AxiosInstance {
  const client = create({
    baseURL,
    timeout: env.requestTimeoutMs,
    headers: { Accept: 'application/json' },
  });

  client.interceptors.request.use((config) => {
    console.log('[httpClient] Requesting:', (config.baseURL ?? '') + (config.url ?? ''));
    const token = bridge.getToken();
    if (token) config.headers.set('Authorization', `Bearer ${token}`);
    return config;
  });

  client.interceptors.response.use(
    (response) => {
      console.log('[httpClient] Success:', response.config.url, response.status);
      return response;
    },
    (error: unknown) => {
      const normalized = normalizeError(error);
      // Raw AxiosError includes Authorization headers and request bodies.
      console.log('[httpClient] Request failed:', normalized.status);
      const sentToken = isAxiosError(error) && error.config?.headers?.get?.('Authorization');
      if (normalized.status === 401 && sentToken) bridge.onUnauthorized();
      return Promise.reject(normalized);
    },
  );
  return client;
}

export const http = createHttpClient();

/** Gọi API và trả dữ liệu thô. Mọi lỗi đã là ApiError. */
export async function apiRequest<T = unknown>(config: AxiosRequestConfig): Promise<T> {
  const response = await http.request<T>(config);
  return response.data;
}
