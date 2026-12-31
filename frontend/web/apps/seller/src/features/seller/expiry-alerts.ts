import { apiTime, num, str, type Raw } from "../../lib/api";

export function isExpiredAlert(alert: Raw): boolean {
  return str(alert.loaiCanhBao) === "EXPIRED" || num(alert.soNgayConLai) <= 0;
}

/** Keeps unexpired expiry warnings at the top (nearest first) and pushes expired rows to the bottom. */
export function sortExpiryAlerts(alerts: Raw[]): Raw[] {
  return [...alerts].sort((a, b) => {
    const aExpired = isExpiredAlert(a) ? 1 : 0;
    const bExpired = isExpiredAlert(b) ? 1 : 0;
    if (aExpired !== bExpired) return aExpired - bExpired;

    const aLeft = num(a.soNgayConLai);
    const bLeft = num(b.soNgayConLai);
    if (!aExpired) {
      if (aLeft !== bLeft) return aLeft - bLeft;
      const aTime = a.hanSuDung ? apiTime(a.hanSuDung) : Number.MAX_SAFE_INTEGER;
      const bTime = b.hanSuDung ? apiTime(b.hanSuDung) : Number.MAX_SAFE_INTEGER;
      const safeATime = Number.isFinite(aTime) ? aTime : Number.MAX_SAFE_INTEGER;
      const safeBTime = Number.isFinite(bTime) ? bTime : Number.MAX_SAFE_INTEGER;
      if (safeATime !== safeBTime) return safeATime - safeBTime;
    } else {
      if (aLeft !== bLeft) return bLeft - aLeft;
      const aTime = a.hanSuDung ? apiTime(a.hanSuDung) : 0;
      const bTime = b.hanSuDung ? apiTime(b.hanSuDung) : 0;
      const safeATime = Number.isFinite(aTime) ? aTime : 0;
      const safeBTime = Number.isFinite(bTime) ? bTime : 0;
      if (safeATime !== safeBTime) return safeBTime - safeATime;
    }

    return num(b.maCanhBao) - num(a.maCanhBao);
  });
}
