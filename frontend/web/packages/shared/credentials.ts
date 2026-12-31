export const usernameWhitespaceError = "Tên tài khoản không được chứa khoảng trắng.";
export const usernameHint = "4–50 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới. Không có khoảng trắng ở giữa; khoảng trắng đầu/cuối được bỏ qua.";
export const normalizeUsername = (value: string) => value.trim();
export function registrationUsernameError(value: string, buyer = true): string | null {
  const name = normalizeUsername(value);
  if (/\s/u.test(name)) return usernameWhitespaceError;
  if (buyer && !/^[A-Za-z0-9][A-Za-z0-9._]{3,49}$/.test(name)) return usernameHint;
  if (!name || name.length > 50) return "Tên tài khoản phải có 1–50 ký tự.";
  return null;
}
