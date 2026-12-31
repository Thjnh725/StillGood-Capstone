import type { Store } from "../../lib/api";

export type Coordinates = { latitude: number; longitude: number };
export function coordinates(
  latitude: unknown,
  longitude: unknown,
): Coordinates | null {
  if (
    [latitude, longitude].some(
      (v) =>
        v == null ||
        (typeof v !== "number" && typeof v !== "string") ||
        String(v).trim() === "",
    )
  )
    return null;
  const lat = Number(latitude),
    lng = Number(longitude);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
    ? { latitude: lat, longitude: lng }
    : null;
}
/** Great-circle distance in kilometres, not a driving distance or delivery estimate. */
export function distanceKm(
  a: Coordinates | null,
  b: Coordinates | null,
): number | null {
  if (!a || !b) return null;
  const radians = (v: number) => (v * Math.PI) / 180;
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}
export function distanceLabel(value: number | null) {
  if (value === null) return "Chưa xác định khoảng cách";
  if (value < 0.1) return "Dưới 100 m";
  return value < 1
    ? `${Math.round(value * 1000)} m`
    : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km`;
}
export function discoverStores(
  stores: Store[],
  origin: Coordinates | null,
  radius: number | null,
  category: number | null,
  search: string,
  sort: string,
) {
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  return stores
    .map((shop) => ({
      shop,
      distance: distanceKm(origin, coordinates(shop.latitude, shop.longitude)),
    }))
    .filter(
      ({ shop, distance }) =>
        (radius === null ||
          (origin !== null && distance !== null && distance <= radius)) &&
        (category === null ||
          shop.categories?.some((c) => c.id === category)) &&
        normalize(`${shop.name} ${shop.address}`).includes(
          normalize(search.trim()),
        ),
    )
    .sort((a, b) =>
      sort === "nearest"
        ? (a.distance ?? Infinity) - (b.distance ?? Infinity) ||
          a.shop.name.localeCompare(b.shop.name, "vi")
        : a.shop.name.localeCompare(b.shop.name, "vi"),
    );
}

/** What to tell a buyer about a store that is temporarily locked; null for a store that is selling. */
export function lockNotice(s: { locked?: boolean; lockedUntil?: string }): string | null {
  if (!s.locked) return null;
  const until = s.lockedUntil ? new Date(s.lockedUntil.endsWith("Z") ? s.lockedUntil : s.lockedUntil + "Z") : null;
  return until && Number.isFinite(until.getTime())
    ? `Cửa hàng đang tạm khóa đến ngày ${until.toLocaleDateString("vi-VN")}. Sản phẩm tạm thời không bán.`
    : "Cửa hàng đang tạm khóa. Sản phẩm tạm thời không bán.";
}
