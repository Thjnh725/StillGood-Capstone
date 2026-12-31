import { list, num, raw, str } from '@/shared/utils/parse';

import type { Cart, CartLine } from '../types/cart';

export function cartLineFromApi(v: unknown): CartLine {
  const r = raw(v);
  const price = raw(r.price);
  return {
    cartItemId: num(r.maChiTietGioHang),
    lotId: num(r.maLo),
    productId: num(r.maSanPham),
    storeId: num(r.maCuaHang),
    storeName: str(r.tenCuaHang) || 'Cửa hàng',
    name: str(r.tenSanPham),
    image: str(r.hinhAnh),
    quantity: num(r.soLuong),
    price: num(price.giaBan),
    originalPrice: num(price.giaGoc),
    discount: num(price.phanTramGiam),
    expiry: str(r.hanSuDung),
    available: r.available === true,
    pickupDeadline: str(r.hanNhanToiDa) || undefined,
    weightGrams: r.trongLuongGram == null ? undefined : num(r.trongLuongGram),
  };
}

/** Phản hồi GET /api/cart: { items, tongTien }. */
export function cartFromApi(v: unknown): Cart {
  const r = raw(v);
  return { lines: list(r.items).map(cartLineFromApi), total: num(r.tongTien) };
}

/** Tổng chỉ để hiển thị; số tiền thật do server tính lại khi đặt hàng. */
export function payableTotal(lines: CartLine[]): number {
  return lines.filter((l) => l.available).reduce((sum, l) => sum + l.price * l.quantity, 0);
}

export function groupByStore(
  lines: CartLine[],
  stores?: { id: number; address?: string }[],
): { storeId: number; storeName: string; storeAddress?: string; lines: CartLine[] }[] {
  const map = new Map<number, { storeId: number; storeName: string; storeAddress?: string; lines: CartLine[] }>();
  for (const line of lines) {
    const store = stores?.find((s) => s.id === line.storeId);
    const group = map.get(line.storeId) ?? {
      storeId: line.storeId,
      storeName: line.storeName,
      storeAddress: store?.address,
      lines: [],
    };
    group.lines.push(line);
    map.set(line.storeId, group);
  }
  return [...map.values()];
}
