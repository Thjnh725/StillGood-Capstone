import { num, str, type Raw } from "../../lib/api";
import { lotExpiry } from "./lot-expiry";

/** Current stock only. Historical sale snapshots/alert records are deliberately excluded. */
export function lotInventorySummary(lots: Raw[], now = Date.now()) {
  const buckets: Record<string, number> = {
    total: 0,
    expired: 0,
    within3: 0,
    within7: 0,
    within14: 0,
    over14: 0,
    normal: 0,
    unknown: 0,
  };
  let nearExpiryUnits = 0;
  const unique = new Map(lots.map((l) => [num(l.maLo), l]));
  for (const lot of unique.values()) {
    if (["DISPOSED", "RETURNED"].includes(str(lot.trangThai))) continue;
    const units = Math.max(0, num(lot.soLuongTon));
    const group = lotExpiry(lot, now).group;
    buckets.total += units;
    if (group === "expired") {
      buckets.expired += units;
    } else if (["today", "1-3"].includes(group)) {
      buckets.within3 += units;
      nearExpiryUnits += units;
    } else if (group === "4-7") {
      buckets.within7 += units;
      nearExpiryUnits += units;
    } else if (group === "8-14") {
      buckets.within14 += units;
      buckets.normal += units;
      nearExpiryUnits += units;
    } else if (group === "over14") {
      buckets.over14 += units;
      buckets.normal += units;
    } else {
      buckets.unknown += units;
      buckets.normal += units;
    }
  }
  return {
    buckets,
    nearExpiryUnits,
    expiredUnits: buckets.expired,
    safeStockUnits: buckets.over14,
    nearExpiryInventoryPercent: buckets.total
      ? (nearExpiryUnits * 100) / buckets.total
      : 0,
  };
}
