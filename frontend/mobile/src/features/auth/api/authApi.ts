import { apiRequest } from '@/core/api/httpClient';
import { sessionFromLogin, type Session } from '@/core/auth/session';

export type LoginInput = { username: string; password: string };

export type RegisterBuyerInput = {
  username: string;
  password: string;
  fullName: string;
  email: string;
  phoneNumber: string;
};

/** POST /api/auth/login?role=buyer. V2 chọn vai trò qua query, không suy từ dữ liệu client. */
export async function loginBuyer(input: LoginInput): Promise<Session> {
  const data = await apiRequest({
    url: '/api/auth/login',
    method: 'POST',
    params: { role: 'buyer' },
    data: { username: input.username.trim(), password: input.password },
  });
  const session = sessionFromLogin(data);
  if (session.role !== 'Buyer') throw new Error('Tài khoản này không phải tài khoản người mua.');
  return session;
}

/** POST /api/auth/register/buyer. Tên trường DTO của V2 là tiếng Anh (Username, FullName, PhoneNumber). */
export async function registerBuyer(input: RegisterBuyerInput): Promise<void> {
  await apiRequest({
    url: '/api/auth/register/buyer',
    method: 'POST',
    data: {
      username: input.username.trim(),
      password: input.password,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      phoneNumber: input.phoneNumber.trim(),
    },
  });
}

/** POST /api/auth/logout thu hồi token phía server. Lỗi mạng không được chặn việc đăng xuất cục bộ. */
export async function logout(): Promise<void> {
  await apiRequest({ url: '/api/auth/logout', method: 'POST' });
}
