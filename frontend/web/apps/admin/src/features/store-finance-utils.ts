import { num, str, type Raw } from "@stillgood/shared/api";

export interface StoreFinanceItem {
  maCuaHang: number;
  tenCuaHang: string;
  gmv30Ngay: number;
  soDon30Ngay: number;
  hoaHong30Ngay: number;
  hoanTru30Ngay: number;
  soDuKhaDung: number;
  soDuTamGiu: number;
}

export type ActivityFilter = "active" | "zero" | "all";
export type SortOption = "gmv" | "orders" | "available" | "holding" | "name";

export function parseStore(rawItem: Raw): StoreFinanceItem {
  const maCuaHang = num(rawItem.maCuaHang);
  const tenRaw = str(rawItem.tenCuaHang).trim();
  return {
    maCuaHang,
    tenCuaHang: tenRaw || `Cửa hàng #${maCuaHang}`,
    gmv30Ngay: Math.max(0, num(rawItem.gmv30Ngay)),
    soDon30Ngay: Math.max(0, num(rawItem.soDon30Ngay)),
    hoaHong30Ngay: Math.max(0, num(rawItem.hoaHong30Ngay)),
    hoanTru30Ngay: Math.max(0, num(rawItem.hoanTru30Ngay)),
    soDuKhaDung: Math.max(0, num(rawItem.soDuKhaDung)),
    soDuTamGiu: Math.max(0, num(rawItem.soDuTamGiu)),
  };
}

export function hasActivity(store: StoreFinanceItem): boolean {
  return (
    store.gmv30Ngay > 0 ||
    store.soDon30Ngay > 0 ||
    store.hoaHong30Ngay > 0 ||
    store.hoanTru30Ngay > 0 ||
    store.soDuKhaDung > 0 ||
    store.soDuTamGiu > 0
  );
}

export function calculateBalanceRatio(
  soDuKhaDung: number,
  soDuTamGiu: number
): { availablePct: number; holdingPct: number; total: number } {
  const total = soDuKhaDung + soDuTamGiu;
  if (total <= 0) {
    return { availablePct: 0, holdingPct: 0, total: 0 };
  }
  const availablePct = Math.round((soDuKhaDung / total) * 100);
  const holdingPct = 100 - availablePct;
  return { availablePct, holdingPct, total };
}

export function filterAndSortStores(
  stores: StoreFinanceItem[],
  query: string,
  filter: ActivityFilter,
  sort: SortOption
): StoreFinanceItem[] {
  let result = stores;

  // 1. Filter by activity status
  if (filter === "active") {
    result = result.filter(hasActivity);
  } else if (filter === "zero") {
    result = result.filter((s) => !hasActivity(s));
  }

  // 2. Filter by search query (name or store ID)
  if (query.trim()) {
    const q = query.trim().toLowerCase();
    result = result.filter((s) => {
      const name = s.tenCuaHang.toLowerCase();
      const idStr = String(s.maCuaHang);
      return name.includes(q) || idStr.includes(q) || `#${idStr}`.includes(q);
    });
  }

  // 3. Sort
  return [...result].sort((a, b) => {
    switch (sort) {
      case "gmv":
        return (
          b.gmv30Ngay - a.gmv30Ngay ||
          b.soDon30Ngay - a.soDon30Ngay ||
          a.tenCuaHang.localeCompare(b.tenCuaHang, "vi")
        );
      case "orders":
        return (
          b.soDon30Ngay - a.soDon30Ngay ||
          b.gmv30Ngay - a.gmv30Ngay ||
          a.tenCuaHang.localeCompare(b.tenCuaHang, "vi")
        );
      case "available":
        return (
          b.soDuKhaDung - a.soDuKhaDung ||
          b.gmv30Ngay - a.gmv30Ngay ||
          a.tenCuaHang.localeCompare(b.tenCuaHang, "vi")
        );
      case "holding":
        return (
          b.soDuTamGiu - a.soDuTamGiu ||
          b.gmv30Ngay - a.gmv30Ngay ||
          a.tenCuaHang.localeCompare(b.tenCuaHang, "vi")
        );
      case "name":
        return a.tenCuaHang.localeCompare(b.tenCuaHang, "vi", { sensitivity: "base" });
      default:
        return 0;
    }
  });
}
