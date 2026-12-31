import type { Product } from "./api";
import { apiTime } from "./datetime.ts";

export function availableProduct(
  product: Product,
  now: number,
): Product | null {
  const lots = product.lots.filter(
    (lot) =>
      lot.stock > 0 &&
      Number.isFinite(apiTime(lot.expiry)) &&
      apiTime(lot.expiry) > now &&
      (!lot.availableUntil || apiTime(lot.availableUntil) > now),
  );
  if (!lots.length) return null;
  const best = lots.reduce((a, b) => (a.price <= b.price ? a : b));
  return { ...product, lots, price: best.price, discount: best.discount };
}

export function availableProducts(products: Product[], now: number): Product[] {
  return products
    .map((p) => availableProduct(p, now))
    .filter((p): p is Product => p !== null);
}

export function nextProductExpiry(
  products: Product[],
  now: number,
): number | null {
  const dates = products
    .flatMap((p) =>
      p.lots.filter((l) => l.stock > 0).flatMap((l) =>
        l.availableUntil ? [apiTime(l.expiry), apiTime(l.availableUntil)] : [apiTime(l.expiry)]),
    )
    .filter((date) => Number.isFinite(date) && date > now);
  return dates.length ? Math.min(...dates) : null;
}
