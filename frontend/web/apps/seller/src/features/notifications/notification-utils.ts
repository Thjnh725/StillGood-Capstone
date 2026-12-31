export const CATEGORY_LABELS = {
  orders: "Đơn hàng", shipping: "Vận chuyển", reviews: "Đánh giá", finance: "Tài chính",
  complaints: "Khiếu nại & Hoàn tiền", promotions: "Khuyến mãi", system: "Hệ thống", expiry: "Hạn sử dụng",
} as const;
export type NotificationCategory = keyof typeof CATEGORY_LABELS;
export type AppNotification = {
  id: number; loai: string; tieuDe: string; noiDung: string; duLieu: Record<string, unknown>;
  daDoc: boolean; thoiGian: string; amThanh: string | null;
};
export type NotificationGroup = { category: NotificationCategory; total: number; unread: number; latest: AppNotification };
export function notificationPresentation(item: AppNotification) {
  const category = categoryOf(item.loai);
  const fallback = { title: item.tieuDe, body: item.noiDung, badge: "", tone: "neutral", action: category === "expiry" ? "Kiểm tra cảnh báo" : "Xem chi tiết" };
  if (category !== "expiry") return fallback;
  const level = item.loai.replace(/^HAN_SU_DUNG_/, "");
  const levels: Record<string, { title: string; detail: string; badge: string; tone: string }> = {
    EXPIRED: { title: "Lô hàng đã hết hạn", detail: "Đã hết hạn sử dụng. Kiểm tra tồn kho và xử lý lô hàng.", badge: "Đã hết hạn", tone: "danger" },
    SAME_DAY: { title: "Lô hàng cần xử lý trong ngày", detail: "Còn tối đa 1 ngày sử dụng tại thời điểm cảnh báo.", badge: "Ưu tiên xử lý", tone: "danger" },
    URGENT: { title: "Lô hàng sắp hết hạn", detail: "Còn tối đa 3 ngày sử dụng tại thời điểm cảnh báo.", badge: "Cận hạn ≤ 3 ngày", tone: "warning" },
    MEDIUM: { title: "Lô hàng cần theo dõi hạn dùng", detail: "Còn từ 4 đến 7 ngày sử dụng tại thời điểm cảnh báo.", badge: "Theo dõi · 4–7 ngày", tone: "info" },
    LIGHT: { title: "Nhắc theo dõi hạn dùng", detail: "Còn từ 8 đến 14 ngày sử dụng tại thời điểm cảnh báo.", badge: "Theo dõi · 8–14 ngày", tone: "info" },
  };
  const state = levels[level];
  if (!state) return fallback;
  const lot = String(item.duLieu.maLoCuaNguoiBan ?? "").trim() || item.noiDung.match(/^Lô\s+(.+?):\s*(?:EXPIRED|SAME_DAY|URGENT|MEDIUM|LIGHT)\.?\s*$/)?.[1] || "";
  return { title: state.title, body: `${lot ? `Lô ${lot}. ` : ""}${state.detail}`, badge: state.badge, tone: state.tone, action: "Kiểm tra lô hàng" };
}
export function categoryOf(type: string): NotificationCategory {
  if (type === "DON_HET_HAN_CAN_XU_LY" || type.startsWith("HAN_SU_DUNG_") || type.startsWith("LO_SAP_HET_HAN")) return "expiry";
  if (/^(KHIEU_NAI|HOAN_TIEN)/.test(type) || ["YEU_CAU_DOI_HOAN_MOI", "YEU_CAU_NGUOI_BAN_DONG_Y", "YEU_CAU_LEN_KHIEU_NAI"].includes(type)) return "complaints";
  if (type.startsWith("DANH_GIA")) return "reviews";
  if (/^(RUT_TIEN|DOANH_THU|SO_DU|VI_)/.test(type)) return "finance";
  if (/^(KHUYEN_MAI|VOUCHER)/.test(type)) return "promotions";
  if (/^(SHIPPER_|VAN_CHUYEN_)/.test(type) || ["DON_DANG_GIAO", "DON_SAP_GIAO", "DON_GIAO_THANH_CONG", "DON_GIAO_THAT_BAI", "DON_DA_GIAO_CHO_KHACH", "DON_GIAO_LAI", "DON_DANG_HOAN", "HANG_HOAN_DEN_SHOP", "DON_DA_HOAN_VE"].includes(type)) return "shipping";
  if (type.startsWith("DON_") || type === "NHAC_NHAN_HANG") return "orders";
  return "system";
}
export function parseNotification(row: Record<string, unknown>): AppNotification {
  let data: Record<string, unknown> = {};
  try {
    const value = typeof row.duLieu === "string" ? JSON.parse(row.duLieu) : row.duLieu;
    if (value && typeof value === "object" && !Array.isArray(value)) data = value;
  } catch { /* Legacy or malformed payloads still have readable title/body. */ }
  return { id: Number(row.maThongBao), loai: String(row.loai ?? ""), tieuDe: String(row.tieuDe ?? ""), noiDung: String(row.noiDung ?? ""), duLieu: data,
    daDoc: row.daDoc === true, thoiGian: String(row.thoiGianTao ?? ""), amThanh: row.amThanh ? String(row.amThanh) : null };
}
export function notificationDate(iso: string) {
  return new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
}
export function notificationTime(iso: string, now = Date.now()) {
  const date = notificationDate(iso);
  if (!Number.isFinite(date.getTime())) return "";
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000));
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
  return date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
