export type Coordinates = { latitude: number; longitude: number };

export function parseCoordinates(latitude: unknown, longitude: unknown): Coordinates | null {
  if (latitude == null || longitude == null) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

/** Great-circle distance in kilometres using the Haversine formula */
export function distanceKm(a: Coordinates | null, b: Coordinates | null): number | null {
  if (!a || !b) return null;
  const radians = (v: number) => (v * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

export function distanceLabel(value: number | null | undefined): string {
  if (value == null) return 'Chưa rõ khoảng cách';
  if (value < 0.1) return 'Dưới 100 m';
  if (value < 1) return `${Math.round(value * 1000)} m`;
  return `${value.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
}

/** Predefined popular central districts for quick proximity testing */
export const POPULAR_LOCATIONS: { id: string; name: string; coords: Coordinates }[] = [
  { id: 'q1', name: 'Quận 1 (Trung tâm Bến Nghé)', coords: { latitude: 10.775832, longitude: 106.697928 } },
  { id: 'q3', name: 'Quận 3 (Võ Văn Ngân / CMT8)', coords: { latitude: 10.789332, longitude: 106.674195 } },
  { id: 'q4', name: 'Quận 4 (Trường Chinh / Khánh Hội)', coords: { latitude: 10.755861, longitude: 106.700654 } },
  { id: 'q5', name: 'Quận 5 (Nguyễn Trãi / Chợ Lớn)', coords: { latitude: 10.757576, longitude: 106.666673 } },
  { id: 'q7', name: 'Quận 7 (Phú Mỹ Hưng)', coords: { latitude: 10.725326, longitude: 106.725263 } },
  { id: 'binhthanh', name: 'Bình Thạnh (Hàng Xanh)', coords: { latitude: 10.801042, longitude: 106.711035 } },
  { id: 'thuduc', name: 'TP. Thủ Đức', coords: { latitude: 10.849409, longitude: 106.771661 } },
];

