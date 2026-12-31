import type { AppNotification } from "./use-notifications";

export function notificationTarget(item: Pick<AppNotification, "loai" | "duLieu">) {
  const complaintId = Number(item.duLieu.maKhieuNai);
  if (Number.isSafeInteger(complaintId) && complaintId > 0)
    return { href: "/ho-tro", complaintId };
  if (/^(KHUYEN_MAI|VOUCHER)/.test(item.loai)) {
    const storeId = Number(item.duLieu.maCuaHang);
    return { href: Number.isSafeInteger(storeId) && storeId > 0 ? `/cua-hang/${storeId}` : "/", complaintId: 0 };
  }
  const orderId = Number(item.duLieu.maDonHang);
  return { href: Number.isSafeInteger(orderId) && orderId > 0 ? `/don-hang/${orderId}` : null, complaintId: 0 };
}
