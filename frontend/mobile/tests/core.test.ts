import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';

import { ApiError, normalizeError } from '../src/core/api/apiError';
import { configureAuthBridge, createHttpClient } from '../src/core/api/httpClient';
import { isExpired, sessionFromLogin } from '../src/core/auth/session';

function axiosError(
  status: number,
  data: unknown,
  headers: Record<string, string> = {},
  requestConfig?: InternalAxiosRequestConfig,
) {
  // Axios thật gắn config của chính request vào lỗi, kể cả header Authorization đã được interceptor thêm.
  const config = requestConfig ?? ({ headers: new AxiosHeaders() } as InternalAxiosRequestConfig);
  return new AxiosError('x', 'ERR_BAD_REQUEST', config, {}, {
    status,
    statusText: '',
    data,
    headers,
    config,
  });
}

describe('normalizeError', () => {
  it('đọc { message, code, retryAfterSeconds } của ExceptionMiddleware', () => {
    const e = normalizeError(axiosError(409, { message: 'Hết hàng', code: 'WALLET_INSUFFICIENT', retryAfterSeconds: 3 }));
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(409);
    expect(e.message).toBe('Hết hàng');
    expect(e.code).toBe('WALLET_INSUFFICIENT');
    expect(e.retryAfterSeconds).toBe(3);
  });

  it('đọc ProblemDetails errors theo trường và hạ chữ cái đầu', () => {
    const e = normalizeError(axiosError(400, { title: 'One or more validation errors', errors: { PhoneNumber: ['Phone number is invalid.'] } }));
    expect(e.fields).toEqual({ phoneNumber: 'Phone number is invalid.' });
    expect(e.message).toBe('Phone number is invalid.');
  });

  it('dùng thông báo mặc định cho 429 và 5xx khi body rỗng', () => {
    expect(normalizeError(axiosError(429, '')).message).toMatch(/quá nhanh/);
    expect(normalizeError(axiosError(503, '')).message).toMatch(/Máy chủ/);
  });

  it('lỗi mạng (không có response) có status 0', () => {
    const e = normalizeError(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(e.isNetwork).toBe(true);
  });
});

describe('http client', () => {
  const unauthorized = jest.fn();

  function client(status: number, body: unknown = {}) {
    const instance = createHttpClient('http://api.test');
    instance.defaults.adapter = async (config) => {
      if (status >= 400) throw axiosError(status, body, {}, config);
      return { status, statusText: 'OK', data: body, headers: {}, config };
    };
    return instance;
  }

  beforeEach(() => unauthorized.mockReset());

  it('gắn Bearer token khi có phiên', async () => {
    configureAuthBridge({ getToken: () => 'abc', onUnauthorized: unauthorized });
    const instance = createHttpClient('http://api.test');
    let seen: string | undefined;
    instance.defaults.adapter = async (config) => {
      seen = String(config.headers.get('Authorization'));
      return { status: 200, statusText: 'OK', data: {}, headers: {}, config };
    };
    await instance.get('/api/profile');
    expect(seen).toBe('Bearer abc');
  });

  it('không gắn Authorization khi chưa đăng nhập', async () => {
    configureAuthBridge({ getToken: () => null, onUnauthorized: unauthorized });
    const instance = createHttpClient('http://api.test');
    let seen: unknown = 'unset';
    instance.defaults.adapter = async (config) => {
      seen = config.headers.get('Authorization');
      return { status: 200, statusText: 'OK', data: {}, headers: {}, config };
    };
    await instance.get('/api/products');
    expect(seen == null).toBe(true);
  });

  it('401 trên request có token thì báo hết phiên và ném ApiError', async () => {
    configureAuthBridge({ getToken: () => 'abc', onUnauthorized: unauthorized });
    await expect(client(401, { message: 'hết hạn' }).get('/api/orders')).rejects.toMatchObject({ status: 401 });
    expect(unauthorized).toHaveBeenCalledTimes(1);
  });

  it('401 khi chưa có token (đăng nhập sai) không kích hoạt đăng xuất', async () => {
    configureAuthBridge({ getToken: () => null, onUnauthorized: unauthorized });
    await expect(client(401, { message: 'Sai mật khẩu' }).post('/api/auth/login')).rejects.toMatchObject({ message: 'Sai mật khẩu' });
    expect(unauthorized).not.toHaveBeenCalled();
  });
});

describe('session', () => {
  it('sessionFromLogin nhận phản hồi login của V2', () => {
    const s = sessionFromLogin({
      accessToken: 't', tokenType: 'Bearer', expiresAt: '2030-01-01T00:00:00Z', userId: 5,
      fullName: 'An', email: 'a@x.vn', role: 'Buyer', trangThaiXetDuyet: null, lyDoTuChoi: null,
    });
    expect(s).toMatchObject({ accessToken: 't', userId: 5, role: 'Buyer', email: 'a@x.vn' });
  });

  it('từ chối phản hồi thiếu trường hoặc vai trò lạ', () => {
    expect(() => sessionFromLogin({})).toThrow();
    expect(() => sessionFromLogin({ accessToken: 't', expiresAt: 'x', userId: 1, role: 'Hacker' })).toThrow();
  });

  it('isExpired tính cả đệm 30 giây', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(isExpired({ expiresAt: '2026-01-01T00:00:20Z' }, now)).toBe(true);
    expect(isExpired({ expiresAt: '2026-01-01T00:10:00Z' }, now)).toBe(false);
    expect(isExpired({ expiresAt: 'không phải ngày' }, now)).toBe(true);
  });
});
