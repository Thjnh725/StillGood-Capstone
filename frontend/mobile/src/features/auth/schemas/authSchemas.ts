import { z } from 'zod';

// Quy tắc lấy từ DTO của API V2 (RegisterBuyerRequest, LoginRequest).
const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Nhập tên đăng nhập.').max(50, 'Tên đăng nhập tối đa 50 ký tự.'),
  password: z.string().min(1, 'Nhập mật khẩu.').max(72, 'Mật khẩu tối đa 72 ký tự.'),
});
export type LoginForm = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .refine((value) => !/\s/u.test(value), 'Tên tài khoản không được chứa khoảng trắng.')
      .regex(/^[A-Za-z0-9][A-Za-z0-9._]{3,49}$/, 'Tên đăng nhập gồm 4-50 ký tự: chữ, số, dấu chấm hoặc gạch dưới.'),
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(100, 'Họ tên tối đa 100 ký tự.'),
    email: z.string().trim().max(100, 'Email tối đa 100 ký tự.').email('Email không hợp lệ.'),
    phoneNumber: z
      .string()
      .trim()
      .regex(/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/, 'Số điện thoại không hợp lệ.'),
    password: z
      .string()
      .min(8, 'Mật khẩu tối thiểu 8 ký tự.')
      .refine((v) => utf8Bytes(v) <= 72, 'Mật khẩu tối đa 72 byte.'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu nhập lại không khớp.',
  });
export type RegisterForm = z.infer<typeof registerSchema>;
