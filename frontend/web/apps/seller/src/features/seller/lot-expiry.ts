import { apiTime } from "../../lib/api";

export const BUSINESS_TIME_ZONE = "Asia/Ho_Chi_Minh";
const DAY = 86_400_000;
const OFFSET = 7 * 3_600_000; // Vietnam has no DST.
export const EXPIRY_GROUPS = [
  "expired",
  "today",
  "1-3",
  "4-7",
  "8-14",
  "over14",
  "unknown",
] as const;
export type ExpiryGroup = (typeof EXPIRY_GROUPS)[number];

export function lotExpiry(value: unknown, now = Date.now()) {
  const lot = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  const expiry = apiTime(lot ? lot.hanSuDung : value);
  if (!Number.isFinite(expiry))
    return { days: null, group: "unknown" as ExpiryGroup, expired: false };
  const label = lot?.loaiHanSuDung === 'DATE_ONLY' && lot.maChinhSachHanSuDung && typeof lot.ngayHanSuDungTrenNhan === 'string'
    ? Date.parse(`${lot.ngayHanSuDungTrenNhan}T00:00:00Z`) : NaN;
  const days =
    (Number.isFinite(label) ? Math.floor(label / DAY) : Math.floor((expiry + OFFSET) / DAY)) - Math.floor((now + OFFSET) / DAY);
  // A timestamp remains an exact selling deadline, including earlier today.
  const expired = expiry <= now;
  const group: ExpiryGroup = expired
    ? "expired"
    : days === 0
      ? "today"
      : days <= 3
        ? "1-3"
        : days <= 7
          ? "4-7"
          : days <= 14
            ? "8-14"
            : "over14";
  return { days, group, expired };
}

export function expiryLabel(value: unknown, now = Date.now()) {
  const { days, group } = lotExpiry(value, now);
  return group === "unknown"
    ? "Chưa rõ HSD"
    : group === "expired"
      ? "Đã hết hạn"
      : group === "today"
        ? "Hết hạn hôm nay"
        : `Còn ${days} ngày`;
}

export function canRepriceLot(
  lot: { trangThai?: unknown; hanSuDung?: unknown },
  now = Date.now(),
) {
  return lot.trangThai === "ACTIVE" && apiTime(lot.hanSuDung) > now;
}
