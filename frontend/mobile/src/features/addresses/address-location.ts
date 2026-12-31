export type AddressPoint = { latitude: number; longitude: number };
export function addressPoint(latitude: unknown, longitude: unknown): AddressPoint | null {
  if ([latitude, longitude].some(v => v == null || (typeof v !== 'number' && typeof v !== 'string') || String(v).trim() === '')) return null;
  const lat = Number(latitude), lng = Number(longitude);
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180
    ? { latitude: lat, longitude: lng } : null;
}
export function unchangedAddressPoint(original: string, current: string, point: AddressPoint | null) {
  return original.trim() === current.trim() ? point : null;
}
// Same provider as Web's existing map search. A result is not saved until the buyer selects it.
export async function searchAddressLocations(query: string, signal?: AbortSignal): Promise<{ label: string; point: AddressPoint }[]> {
  if (query.trim().length < 8) throw new Error('Nhập địa chỉ chi tiết, gồm tỉnh/thành phố trước khi tìm vị trí.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(abort, 10000);
  try {
    const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query.trim())}`, { signal: controller.signal });
    if (!response.ok) throw new Error('Không tải được vị trí. Kiểm tra kết nối và thử lại.');
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Dữ liệu vị trí không hợp lệ. Vui lòng thử lại.');
    return rows.flatMap(row => {
      const point = addressPoint(row.lat, row.lon);
      return point && typeof row.display_name === 'string' ? [{ label: row.display_name, point }] : [];
    });
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Tìm vị trí quá lâu hoặc đã hủy. Vui lòng thử lại hoặc chọn địa chỉ khác.');
    throw error;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
