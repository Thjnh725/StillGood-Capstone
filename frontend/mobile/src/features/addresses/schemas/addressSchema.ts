import { z } from 'zod';

export const addressSchema = z.object({
  recipientName: z
    .string()
    .trim()
    .min(2, 'Tên người nhận phải có ít nhất 2 ký tự.')
    .max(100, 'Tên người nhận không được vượt quá 100 ký tự.'),
  phone: z
    .string()
    .trim()
    .regex(/^0(?:3|5|7|8|9)[0-9]{8}$/, 'Số điện thoại không đúng định dạng Việt Nam (10 số, bắt đầu 03, 05, 07, 08, 09).'),
  address: z
    .string()
    .trim()
    .min(5, 'Vui lòng nhập đầy đủ địa chỉ nhận hàng (ít nhất 5 ký tự).')
    .max(500, 'Địa chỉ không được vượt quá 500 ký tự.'),
  isDefault: z.boolean(),
});

export type AddressFormData = z.infer<typeof addressSchema>;
