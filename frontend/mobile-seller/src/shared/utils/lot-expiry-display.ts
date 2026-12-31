import { parseApiDate } from './datetime';

type ExpiryDisplay = {
  expiry?: string; hanSuDung?: unknown;
  expiryKind?: string; loaiHanSuDung?: unknown;
  expiryLabelDate?: string; ngayHanSuDungTrenNhan?: unknown;
  expiryPolicy?: string; maChinhSachHanSuDung?: unknown;
};
export function formatLotExpiry(lot: ExpiryDisplay): string {
  const kind = lot.expiryKind ?? lot.loaiHanSuDung;
  const label = lot.expiryLabelDate ?? lot.ngayHanSuDungTrenNhan;
  const policy = lot.expiryPolicy ?? lot.maChinhSachHanSuDung;
  if (kind === 'DATE_ONLY' && typeof label === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(label) && policy) {
    return label.split('-').reverse().join('/');
  }
  const date = parseApiDate(lot.expiry ?? lot.hanSuDung);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '';
}
