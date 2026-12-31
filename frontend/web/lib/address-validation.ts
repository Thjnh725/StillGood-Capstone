/**
 * Address recipient and phone number validation logic.
 * Enforces business rules across frontend form inputs, submit guards, and unit tests.
 */

export const RECIPIENT_NAME_MIN_LENGTH = 2;
export const RECIPIENT_NAME_MAX_LENGTH = 100;

/**
 * Validates the recipient's full name:
 * - Mandatory (cannot be null, undefined, or empty)
 * - Leading and trailing whitespace is trimmed
 * - Cannot consist only of whitespace
 * - Unicode character length after trim between 2 and 100
 * - Fully supports Vietnamese diacritics
 * - Does not restrict valid person name characters
 * - Never mutates original user input
 *
 * Messages:
 * - Empty/whitespace-only: "Vui lòng nhập tên người nhận."
 * - Shorter than 2 characters: "Tên người nhận phải có ít nhất 2 ký tự."
 * - Exceeds 100 characters: "Tên người nhận không được vượt quá 100 ký tự."
 */
export function validateRecipientName(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return "Vui lòng nhập tên người nhận.";
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "Vui lòng nhập tên người nhận.";
  }

  // Count unicode code points accurately (e.g. for diacritics, composite glyphs)
  const charLength = Array.from(trimmed).length;

  if (charLength < RECIPIENT_NAME_MIN_LENGTH) {
    return "Tên người nhận phải có ít nhất 2 ký tự.";
  }

  if (charLength > RECIPIENT_NAME_MAX_LENGTH) {
    return "Tên người nhận không được vượt quá 100 ký tự.";
  }

  return null;
}

/**
 * Vietnamese mobile phone number format:
 * - 10 digits
 * - Starts with 0
 * - Valid mobile operator prefixes: 03, 05, 07, 08, 09
 */
export const VN_PHONE_REGEX = /^0(?:3|5|7|8|9)[0-9]{8}$/;

/**
 * Validates Vietnamese mobile phone number:
 * - Mandatory
 * - Allows trimming leading/trailing whitespace
 * - Exactly 10 digits
 * - Starts with 0
 * - Valid prefixes: 03, 05, 07, 08, 09
 * - Disallow letters, spaces inside, or special characters
 * - Never automatically coerces invalid numbers into valid ones
 *
 * Messages:
 * - Empty/whitespace-only: "Vui lòng nhập số điện thoại."
 * - Invalid format: "Số điện thoại không đúng định dạng Việt Nam."
 */
export function validatePhoneNumber(
  value: string | null | undefined,
): string | null {
  if (value === null || value === undefined) {
    return "Vui lòng nhập số điện thoại.";
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "Vui lòng nhập số điện thoại.";
  }

  if (!VN_PHONE_REGEX.test(trimmed)) {
    return "Số điện thoại không đúng định dạng Việt Nam.";
  }

  return null;
}

/**
 * Validates both recipient name and phone number together.
 * Returns a map of field name -> error message (empty if all valid).
 */
export function validateRecipientFields(data: {
  tenNguoiNhan?: string | null;
  sdt?: string | null;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  const nameError = validateRecipientName(data.tenNguoiNhan);
  if (nameError) {
    errors.tenNguoiNhan = nameError;
  }

  const phoneError = validatePhoneNumber(data.sdt);
  if (phoneError) {
    errors.sdt = phoneError;
  }

  return errors;
}
