import { apiTime } from "./datetime.ts";

/** Uses the same 1/3/7/14-day warning thresholds as inventory alerts. */
export function expiryTag(expiry: string | undefined, now = Date.now()) {
  const remaining = expiry ? apiTime(expiry) - now : NaN;
  if (!Number.isFinite(remaining))
    return { tone: "unknown", text: "Chưa có hạn dùng" };
  if (remaining <= 0) return { tone: "expired", text: "Đã hết hạn" };
  const days = Math.ceil(remaining / 86_400_000);
  if (remaining < 86_400_000) return { tone: "urgent", text: "Cận hạn · Còn dưới 24 giờ" };
  if (days <= 3) return { tone: "urgent", text: `Cận hạn gấp · Còn ${days} ngày` };
  if (days <= 7) return { tone: "soon", text: `Cận hạn · Còn ${days} ngày` };
  if (days <= 14) return { tone: "approaching", text: `Sắp cận hạn · Còn ${days} ngày` };
  return { tone: "normal", text: `Còn hạn dài · Còn ${days} ngày` };
}

/** Short tag for tables: "Còn x ngày" / "Còn x giờ"; red < 7 days, yellow < 15 days, green otherwise. */
export function expiryShortTag(expiry: string | undefined, now = Date.now()) {
  const remaining = expiry ? apiTime(expiry) - now : NaN;
  if (!Number.isFinite(remaining)) return { tone: "unknown", text: "Chưa có hạn" };
  if (remaining <= 0) return { tone: "danger", text: "Đã hết hạn" };
  if (remaining < 86_400_000)
    return { tone: "danger", text: `Còn ${Math.ceil(remaining / 3_600_000)} giờ` };
  const days = Math.ceil(remaining / 86_400_000);
  const tone = days < 7 ? "danger" : days < 15 ? "warning" : "safe";
  return { tone, text: `Còn ${days} ngày` };
}

export const NEAR_EXPIRY_DAYS = 7;

/**
 * True when a lot has less than 7 days left. Same rule as the API's PaymentPolicy
 * ((HanSuDung - now).TotalDays < 7): exactly 7 days left is NOT near-expiry, 6 days 23 hours is.
 * A missing/invalid date or an already-expired lot gives false: nothing is guessed.
 */
export function isUnderSevenDays(expiry: string | undefined, now = Date.now()) {
  const remaining = expiry ? apiTime(expiry) - now : NaN;
  return Number.isFinite(remaining) && remaining > 0 && remaining < NEAR_EXPIRY_DAYS * 86_400_000;
}
