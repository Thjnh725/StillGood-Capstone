import { labelDateTimeToUtc } from "../../../../../lib/expiry-input";
export function lotDateErrors(
  ngaySanXuat: string,
  hanSuDung: string,
  now = Date.now(),
): { ngaySanXuat?: string; hanSuDung?: string } {
  const errors: { ngaySanXuat?: string; hanSuDung?: string } = {};
  const mfg = ngaySanXuat ? new Date(ngaySanXuat).getTime() : NaN;
  // Match the existing V2 submission handler's date-to-ISO conversion.
  const exp = hanSuDung ? new Date(hanSuDung.includes('T') ? labelDateTimeToUtc(hanSuDung) : hanSuDung).getTime() : NaN;
  if (ngaySanXuat && Number.isNaN(mfg)) {
    errors.ngaySanXuat = "Ngày sản xuất không hợp lệ.";
  } else if (!Number.isNaN(mfg) && mfg > now) {
    errors.ngaySanXuat = "Ngày sản xuất không được ở tương lai.";
  }
  if (hanSuDung && Number.isNaN(exp)) {
    errors.hanSuDung = "Hạn sử dụng không hợp lệ.";
  } else if (!Number.isNaN(exp) && exp <= now) {
    errors.hanSuDung = "Hạn sử dụng phải ở tương lai. Lô đã hết hạn không thể đăng bán.";
  } else if (!Number.isNaN(exp) && !Number.isNaN(mfg) && exp <= mfg) {
    errors.hanSuDung = "Hạn sử dụng phải sau ngày sản xuất.";
  }
  return errors;
}
