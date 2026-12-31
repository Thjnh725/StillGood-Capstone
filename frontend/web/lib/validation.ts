/**
 * Comprehensive client-side form validation utilities for StillGood.
 * Ensures consistent business rules, unicode support, and clear Vietnamese feedback.
 */

import { VN_PHONE_REGEX } from "./address-validation.ts";

export { VN_PHONE_REGEX };

export const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const CCCD_REGEX = /^[0-9]{12}$/;

/**
 * Validates full name:
 * - Minimum 2 characters after trimming
 * - Maximum 100 characters
 * - Supports Unicode Vietnamese diacritics
 */
export function validateFullName(value: string | null | undefined): string | null {
  if (!value || value.trim().length === 0) {
    return "Vui lòng nhập họ và tên.";
  }
  const trimmed = value.trim();
  const charLength = Array.from(trimmed).length;
  if (charLength < 2) {
    return "Họ và tên phải có ít nhất 2 ký tự.";
  }
  if (charLength > 100) {
    return "Họ và tên không được vượt quá 100 ký tự.";
  }
  return null;
}

/**
 * Validates email address:
 * - Optional or required
 * - Format verification
 */
export function validateEmail(value: string | null | undefined, required = true): string | null {
  if (!value || value.trim().length === 0) {
    return required ? "Vui lòng nhập địa chỉ email." : null;
  }
  const trimmed = value.trim();
  if (trimmed.length > 100) {
    return "Địa chỉ email không được vượt quá 100 ký tự.";
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return "Địa chỉ email không đúng định dạng (ví dụ: user@example.com).";
  }
  return null;
}

/**
 * Validates Vietnamese mobile phone number:
 * - 10 digits, starts with 03, 05, 07, 08, 09
 */
export function validatePhoneNumber(value: string | null | undefined, required = false): string | null {
  if (!value || value.trim().length === 0) {
    return required ? "Vui lòng nhập số điện thoại." : null;
  }
  const trimmed = value.trim();
  if (!VN_PHONE_REGEX.test(trimmed)) {
    return "Số điện thoại không đúng định dạng di động Việt Nam (10 chữ số, bắt đầu bằng 03, 05, 07, 08, 09).";
  }
  return null;
}

/**
 * Validates password:
 * - Minimum 6 characters
 * - Maximum 100 characters
 */
export function validatePassword(value: string | null | undefined, min = 6): string | null {
  if (!value || value.length === 0) {
    return "Vui lòng nhập mật khẩu.";
  }
  if (value.length < min) {
    return `Mật khẩu phải có ít nhất ${min} ký tự.`;
  }
  if (value.length > 100) {
    return "Mật khẩu không được vượt quá 100 ký tự.";
  }
  return null;
}

/**
 * Validates Vietnamese 12-digit Citizen Identity Card (CCCD)
 */
export function validateCitizenId(value: string | null | undefined): string | null {
  if (!value || value.trim().length === 0) {
    return "Vui lòng nhập số Căn cước công dân (CCCD).";
  }
  const trimmed = value.trim();
  if (!CCCD_REGEX.test(trimmed)) {
    return "Số CCCD phải gồm đúng 12 chữ số.";
  }
  return null;
}

/**
 * Validates monetary price in VND:
 * - Number valid, integer or numeric >= min
 */
export function validatePrice(value: number | string | null | undefined, min = 1000): string | null {
  if (value === null || value === undefined || value === "") {
    return "Vui lòng nhập giá tiền.";
  }
  const num = typeof value === "number" ? value : Number(value);
  if (isNaN(num)) {
    return "Giá tiền phải là một số hợp lệ.";
  }
  if (num < min) {
    return `Giá tiền phải từ ${min.toLocaleString("vi-VN")}đ trở lên.`;
  }
  return null;
}

/**
 * Validates positive integer (e.g. quantity, stock):
 */
export function validateQuantity(
  value: number | string | null | undefined,
  fieldName = "Số lượng",
  min = 1,
  max?: number,
): string | null {
  if (value === null || value === undefined || value === "") {
    return `Vui lòng nhập ${fieldName.toLowerCase()}.`;
  }
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(num)) {
    return `${fieldName} phải là số nguyên.`;
  }
  if (num < min) {
    return `${fieldName} phải từ ${min} trở lên.`;
  }
  if (max !== undefined && num > max) {
    return `${fieldName} không được vượt quá ${max}.`;
  }
  return null;
}

/**
 * Validates non-empty trimmed text
 */
export function validateRequiredText(
  value: string | null | undefined,
  fieldName: string,
  min = 2,
  max = 200,
): string | null {
  if (!value || value.trim().length === 0) {
    return `Vui lòng nhập ${fieldName.toLowerCase()}.`;
  }
  const trimmed = value.trim();
  const charLength = Array.from(trimmed).length;
  if (charLength < min) {
    return `${fieldName} phải có ít nhất ${min} ký tự.`;
  }
  if (charLength > max) {
    return `${fieldName} không được vượt quá ${max} ký tự.`;
  }
  return null;
}

/**
 * Validates bank account number
 */
export function validateAccountNumber(value: string | null | undefined): string | null {
  if (!value || value.trim().length === 0) {
    return "Vui lòng nhập số tài khoản ngân hàng.";
  }
  const trimmed = value.trim();
  if (!/^[0-9]{6,25}$/.test(trimmed)) {
    return "Số tài khoản ngân hàng phải gồm từ 6 đến 25 chữ số.";
  }
  return null;
}
