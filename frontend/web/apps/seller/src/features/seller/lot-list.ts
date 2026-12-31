import { apiTime, num, str, type Raw } from "../../lib/api";
import { lotExpiry, type ExpiryGroup } from "./lot-expiry";

export type LotFilters = {
  expiry?: ExpiryGroup | "all" | "near";
  stock?: string;
  pricing?: string;
  status?: string;
  query?: string;
  lotId?: number;
};

/** Legacy exact-instant utility; the unified UI displays recorded status and expiry independently. */
export function effectiveLotStatus(
  status: string,
  expiry: string,
  now = Date.now(),
) {
  return status === "ACTIVE" && apiTime(expiry) <= now ? "EXPIRED" : status;
}

/** Display filters over V2 inventory. Never fetches or changes stock/prices. */
export function lotList(
  lots: Raw[],
  products: Raw[],
  storeId: number,
  filter = "all",
  productId = 0,
  page = 1,
  pageSize = 25,
  now = Date.now(),
  filters: LotFilters = {},
) {
  const storeProducts = new Map(
    products
      .filter((p) => num(p.maCuaHang) === storeId)
      .map((p) => [num(p.maSanPham), p]),
  );
  const unique = new Map(
    lots
      .filter(
        (lot) => num(lot.maLo) > 0 && storeProducts.has(num(lot.maSanPham)),
      )
      .map((lot) => [num(lot.maLo), lot]),
  );
  const all = [...unique.values()].map((lot): Raw => ({
    ...lot,
    product: storeProducts.get(num(lot.maSanPham)),
  }));
  const expired = (lot: Raw) => lotExpiry(lot, now).expired;
  const expiring = (lot: Raw) => ["today", "1-3"].includes(lotExpiry(lot, now).group);
  const scope = all.filter((lot) => {
    if (productId && num(lot.maSanPham) !== productId) return false;
    if (filters.lotId && num(lot.maLo) !== filters.lotId) return false;
    if (filters.stock === "in-stock" && num(lot.soLuongTon) <= 0) return false;
    if (filters.stock === "sold-out" && num(lot.soLuongTon) > 0) return false;
    if (filters.pricing === "auto" && lot.tuDongDieuChinhGia !== true)
      return false;
    if (filters.pricing === "manual" && lot.tuDongDieuChinhGia !== false)
      return false;
    if (
      filters.status &&
      filters.status !== "all" &&
      str(lot.trangThai) !== filters.status
    )
      return false;
    const q = (filters.query || "").trim().toLocaleLowerCase("vi");
    const product = lot.product as Raw;
    if (
      q &&
      ![
        product.tenSanPham,
        product.maSKU,
        lot.maLoCuaNguoiBan,
        lot.maLoNhaSanXuat,
        lot.maLo,
      ].some((v) =>
        String(v ?? "")
          .toLocaleLowerCase("vi")
          .includes(q),
      )
    )
      return false;
    return true;
  });
  const expiryCounts = Object.fromEntries(
    [
      "all",
      "expired",
      "today",
      "1-3",
      "4-7",
      "8-14",
      "over14",
      "unknown",
      "near",
    ].map((key) => [
      key,
      scope.filter(
        (lot) =>
          key === "all" ||
          (key === "near"
            ? ["today", "1-3", "4-7", "8-14"].includes(
                lotExpiry(lot, now).group,
              )
            : lotExpiry(lot, now).group === key),
      ).length,
    ]),
  );
  const filtered = scope
    .filter((lot) => {
      const group = lotExpiry(lot, now).group;
      if (
        filters.expiry &&
        filters.expiry !== "all" &&
        (filters.expiry === "near"
          ? !["today", "1-3", "4-7", "8-14"].includes(group)
          : group !== filters.expiry)
      )
        return false;
      if (filter === "active")
        return lot.trangThai === "ACTIVE" && !expired(lot) && num(lot.soLuongTon) > 0;
      if (filter === "expiring") return expiring(lot);
      if (filter === "expired") return expired(lot);
      if (filter === "sold-out")
        return num(lot.soLuongTon) <= 0;
      if (filter === "manual") return lot.tuDongDieuChinhGia === false;
      return true;
    })
    .sort((a, b) => (expired(a) ? 1 : 0) - (expired(b) ? 1 : 0));
  const size = Math.max(1, Math.floor(pageSize) || 25);
  const currentPage = Math.max(
    1,
    Math.min(
      Math.floor(page) || 1,
      Math.max(1, Math.ceil(filtered.length / size)),
    ),
  );
  return {
    items: filtered.slice((currentPage - 1) * size, currentPage * size),
    total: filtered.length,
    currentPage,
    expiryCounts,
    summary: {
      total: all.length,
      inStock: scope.filter((lot) => num(lot.soLuongTon) > 0).length,
      active: all.filter((lot) => lot.trangThai === "ACTIVE").length,
      expiring: all.filter(expiring).length,
      expired: expiryCounts.expired,
      totalUnits: scope.reduce((sum, l) => sum + Math.max(0, num(l.soLuongTon)), 0),
      safeUnits: scope
        .filter((l) => lotExpiry(l, now).group === "over14")
        .reduce((sum, l) => sum + Math.max(0, num(l.soLuongTon)), 0),
      nearUnits: scope
        .filter((l) => ["today", "1-3", "4-7", "8-14"].includes(lotExpiry(l, now).group))
        .reduce((sum, l) => sum + Math.max(0, num(l.soLuongTon)), 0),
      expiredUnits: scope
        .filter((l) => lotExpiry(l, now).expired)
        .reduce((sum, l) => sum + Math.max(0, num(l.soLuongTon)), 0),
    },
  };
}
