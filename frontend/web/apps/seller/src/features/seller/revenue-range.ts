const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VN_DATE_SLASH = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;
const VN_DATE_DIGITS = /^(\d{2})(\d{2})(\d{4})$/;
const DAY_MS = 86400000;
const MAX_RANGE_DAYS = 366;

const pad2 = (n: number) => String(n).padStart(2, "0");

export function parseIsoDate(value: string): Date | null {
  const match = ISO_DATE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function isoToVnDate(value: string): string {
  const parsed = parseIsoDate(value);
  if (!parsed) return "";
  return `${pad2(parsed.getUTCDate())}/${pad2(parsed.getUTCMonth() + 1)}/${parsed.getUTCFullYear()}`;
}

export function parseVnDateToIso(display: string): string {
  const trimmed = display.trim();
  const match = VN_DATE_SLASH.exec(trimmed) ?? VN_DATE_DIGITS.exec(trimmed);
  if (!match) return "";
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1900 || year > 2100) return "";
  const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
  return parseIsoDate(candidate) ? candidate : "";
}

export function shiftIsoDate(value: string, days: number): string {
  const parsed = parseIsoDate(value);
  if (!parsed) return "";
  const shifted = new Date(parsed.getTime() + days * DAY_MS);
  return shifted.toISOString().slice(0, 10);
}

export function validateRevenueRange(range: { from: string; to: string }): string {
  const from = parseIsoDate(range.from);
  const to = parseIsoDate(range.to);
  if (!from || !to) {
    return "Vui lòng chọn đầy đủ Từ ngày và Đến ngày hợp lệ.";
  }
  if (from.getTime() > to.getTime()) {
    return "Từ ngày không được sau Đến ngày.";
  }
  const inclusiveDays = Math.round((to.getTime() + DAY_MS - from.getTime()) / DAY_MS);
  if (inclusiveDays > MAX_RANGE_DAYS) {
    return "Khoảng thời gian thống kê tối đa 366 ngày.";
  }
  return "";
}
