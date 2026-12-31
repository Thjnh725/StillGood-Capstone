import { apiTime } from './datetime';

export type ExpiryTone = 'unknown' | 'expired' | 'urgent' | 'soon' | 'approaching' | 'normal';

/** Ngưỡng 1/3/7/14 ngày, trùng web (lib/expiry.ts) và cảnh báo tồn kho phía API. */
export function expiryTag(expiry: string | undefined, now: number = Date.now()): { tone: ExpiryTone; text: string } {
  const remaining = expiry ? apiTime(expiry) - now : NaN;
  if (!Number.isFinite(remaining)) return { tone: 'unknown', text: 'Chưa có hạn dùng' };
  if (remaining <= 0) return { tone: 'expired', text: 'Đã hết hạn' };
  const days = Math.ceil(remaining / 86_400_000);
  if (remaining < 86_400_000) return { tone: 'urgent', text: 'Cận hạn · Còn dưới 24 giờ' };
  if (days <= 3) return { tone: 'urgent', text: `Cận hạn gấp · Còn ${days} ngày` };
  if (days <= 7) return { tone: 'soon', text: `Cận hạn · Còn ${days} ngày` };
  if (days <= 14) return { tone: 'approaching', text: `Sắp cận hạn · Còn ${days} ngày` };
  return { tone: 'normal', text: `Còn hạn dài · Còn ${days} ngày` };
}
