// Quy ước thời gian của API V2: mọi mốc thời gian là UTC, nhưng nhiều trường được gửi không kèm "Z"
// (ví dụ "2026-10-20T00:44:00"). `new Date()` sẽ hiểu chuỗi đó là giờ máy, lệch 7 giờ ở Việt Nam.
// Vì vậy: chuỗi có múi giờ rõ ràng thì giữ nguyên, chuỗi không có thì coi là UTC.
// Giá trị chỉ có ngày ("2026-10-20", DateOnly) không phải một thời điểm nên không đổi múi giờ.
// Port từ web/lib/datetime.ts.

const ZONE = /T[^Z+-]*(Z|[+-]\d{2}(:?\d{2})?)$/i;

export function parseApiDate(value: unknown): Date {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value !== 'string') return new Date(NaN);
  const text = value.trim();
  if (!text) return new Date(NaN);
  if (!/T/i.test(text)) return new Date(text);
  return new Date(ZONE.test(text) ? text : `${text}Z`);
}

export function apiTime(value: unknown): number {
  return parseApiDate(value).getTime();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "20/10/2026" theo giờ máy người dùng; ngày thuần (DateOnly) giữ nguyên ngày. */
export function formatApiDate(value: unknown, fallback = ''): string {
  const date = parseApiDate(value);
  if (Number.isNaN(date.getTime())) return fallback;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
  }
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** "20/10/2026 09:00" theo giờ máy người dùng. */
export function formatApiDateTime(value: unknown, fallback = ''): string {
  const date = parseApiDate(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return `${formatApiDate(value)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
