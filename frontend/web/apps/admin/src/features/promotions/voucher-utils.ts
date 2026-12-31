import { num, parseApiDate, str, type Raw } from "@stillgood/shared/api";

export { parseApiDate };

// Everything here is presentation + client-side validation. The API re-validates all of it and decides the
// funding source itself; nothing in this file is trusted for money.

export type DiscountKind = "PHAN_TRAM" | "SO_TIEN";
// GIAM_GIA takes money off the goods; FREESHIP covers part of the shipping fee (always a platform voucher).
export type OfferType = "GIAM_GIA" | "FREESHIP";
export type DisplayStatus = "ACTIVE" | "UPCOMING" | "ENDED" | "EXHAUSTED" | "PAUSED";

export interface VoucherDraft {
  loai: OfferType;
  ma: string;
  ten: string;
  moTa: string;
  kind: DiscountKind;
  giaTri: number;
  capped: boolean;
  giamToiDa: number;
  donToiThieu: number;
  limited: boolean;
  soLuong: number;
  moiNguoiToiDa: number;
  tuNgay: string;
  tuGio: string;
  denNgay: string;
  denGio: string;
}

// Reading API timestamps lives in ONE place (lib/datetime.ts): a time with no zone mark is UTC. Re-exported here for the promotion screens.

const pad = (n: number) => String(n).padStart(2, "0");
export const formatDate = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
export const formatTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const formatDateTime = (iso: string) => {
  const d = parseApiDate(iso);
  return Number.isNaN(d.getTime()) ? "—" : `${formatDate(d)} ${formatTime(d)}`;
};
// "20.000 ₫": whole đồng, formatted by the Vietnamese locale (no floating-point arithmetic on money here).
const vndFormat = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
export const formatVnd = (n: number) => vndFormat.format(Math.round(n));
export const shortDate = (iso: string) => {
  const d = parseApiDate(iso);
  return Number.isNaN(d.getTime()) ? "—" : formatDate(d);
};

// A server failure ("Lỗi xử lý. Kiểm tra log máy chủ.", HTTP 500 …) is for developers. The admin gets a plain,
// actionable sentence; validation messages written for people (409 "Mã khuyến mãi đã tồn tại.") pass through.
export function friendlyError(e: unknown, fallback: string) {
  const message = e instanceof Error ? e.message : "";
  return !message || /log máy chủ|server error|Failed to fetch|NetworkError|Hệ thống đang bận|Unexpected token|<html/i.test(message) ? fallback : message;
}

// DD/MM/YYYY + HH:mm (24h) -> Date, or null if either part is not a real date/time.
export function parseDateTime(date: string, time: string): Date | null {
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [day, month, year, hour, minute] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  const result = new Date(year, month - 1, day, hour, minute, 0, 0);
  const real = result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day && hour < 24 && minute < 60;
  return real ? result : null;
}

export function defaultDraft(): VoucherDraft {
  const start = new Date();
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 30 * 86400000);
  end.setHours(23, 59, 0, 0);
  return {
    loai: "GIAM_GIA", ma: "", ten: "", moTa: "", kind: "PHAN_TRAM", giaTri: 10, capped: true, giamToiDa: 50000, donToiThieu: 100000,
    limited: false, soLuong: 100, moiNguoiToiDa: 1,
    tuNgay: formatDate(start), tuGio: formatTime(start), denNgay: formatDate(end), denGio: formatTime(end),
  };
}

export function draftFromRow(v: Raw): VoucherDraft {
  const start = parseApiDate(str(v.hieuLucTu));
  const end = parseApiDate(str(v.hieuLucDen));
  const kind: DiscountKind = v.loaiGiam === "SO_TIEN" ? "SO_TIEN" : "PHAN_TRAM";
  return {
    loai: v.loaiUuDai === "FREESHIP" ? "FREESHIP" : "GIAM_GIA", ma: str(v.ma), ten: str(v.tenChuongTrinh), moTa: str(v.moTa), kind, giaTri: num(v.giaTri),
    capped: v.giamToiDa != null, giamToiDa: v.giamToiDa != null ? num(v.giamToiDa) : 50000, donToiThieu: num(v.donToiThieu),
    limited: v.soLuong != null, soLuong: v.soLuong != null ? num(v.soLuong) : 100, moiNguoiToiDa: num(v.moiNguoiToiDa) || 1,
    tuNgay: formatDate(start), tuGio: formatTime(start), denNgay: formatDate(end), denGio: formatTime(end),
  };
}

export type DraftErrors = Partial<Record<keyof VoucherDraft | "thoiGian", string>>;

export function validateDraft(d: VoucherDraft, editing: boolean, started = editing, now = new Date()): DraftErrors {
  const e: DraftErrors = {};
  if (!editing && !/^[A-Za-z0-9]{3,30}$/.test(d.ma.trim())) e.ma = "Mã gồm 3–30 chữ không dấu hoặc số, không có khoảng trắng.";
  // Older platform promotions were created without a name: only a NEW one must have it.
  if (!editing && !d.ten.trim()) e.ten = "Nhập tên chương trình để dễ nhận ra trong danh sách.";
  if (d.kind === "PHAN_TRAM") {
    if (!(d.giaTri > 0 && d.giaTri <= 100)) e.giaTri = "Phần trăm giảm phải lớn hơn 0 và tối đa 100.";
    else if (Math.abs(d.giaTri * 100 - Math.round(d.giaTri * 100)) > 0.000001) e.giaTri = "Phần trăm giảm chỉ được có tối đa 2 chữ số thập phân.";
    if (d.capped && !(d.giamToiDa > 0)) e.giamToiDa = "Nhập mức giảm tối đa lớn hơn 0, hoặc chọn không giới hạn.";
  } else {
    if (!(d.giaTri > 0)) e.giaTri = "Số tiền giảm phải lớn hơn 0.";
    // The amount of a free-shipping code is a part of the fee, not of the goods, so it need not stay under the minimum order.
    else if (d.loai !== "FREESHIP" && d.donToiThieu > 0 && d.giaTri > d.donToiThieu) e.giaTri = "Số tiền giảm không được lớn hơn đơn hàng tối thiểu.";
  }
  if (!Number.isInteger(d.donToiThieu) || d.donToiThieu < 0 || d.donToiThieu > 100000000) e.donToiThieu = "Nhập đơn hàng tối thiểu từ 0 đến 100.000.000 đ, không có phần lẻ.";
  if (d.limited && (!Number.isSafeInteger(d.soLuong) || d.soLuong <= 0 || d.soLuong > 1000000)) e.soLuong = "Tổng lượt sử dụng phải là số nguyên từ 1 đến 1.000.000.";
  if (!Number.isSafeInteger(d.moiNguoiToiDa) || d.moiNguoiToiDa <= 0 || d.moiNguoiToiDa > 100) e.moiNguoiToiDa = "Giới hạn mỗi khách phải là số nguyên hợp lệ, tối thiểu 1 lượt.";
  else if (d.limited && d.soLuong > 0 && d.moiNguoiToiDa > d.soLuong) e.moiNguoiToiDa = "Không được lớn hơn tổng lượt sử dụng.";
  const start = parseDateTime(d.tuNgay, d.tuGio);
  const end = parseDateTime(d.denNgay, d.denGio);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!start) e.tuNgay = "Nhập ngày giờ bắt đầu theo dạng DD/MM/YYYY và HH:mm.";
  else if (!started && start < todayStart) e.tuNgay = "Ngày bắt đầu không được ở trong quá khứ.";
  if (!end) e.denNgay = "Nhập ngày giờ kết thúc theo dạng DD/MM/YYYY và HH:mm.";
  if (start && end && end < start) e.thoiGian = "Thời gian kết thúc không được trước thời gian bắt đầu.";
  else if (end && !editing && end.getTime() <= now.getTime()) e.thoiGian = "Thời gian kết thúc phải ở tương lai.";
  return e;
}

export function toPayload(d: VoucherDraft, trangThai = "ACTIVE") {
  return {
    loaiUuDai: d.loai,
    ma: d.ma.trim().toUpperCase(),
    tenChuongTrinh: d.ten.trim(),
    moTa: d.moTa.trim() || null,
    loaiGiam: d.kind,
    giaTri: d.giaTri,
    giamToiDa: d.kind === "PHAN_TRAM" && d.capped ? d.giamToiDa : null,
    donToiThieu: d.donToiThieu,
    soLuong: d.limited ? d.soLuong : null,
    moiNguoiToiDa: d.moiNguoiToiDa,
    hieuLucTu: parseDateTime(d.tuNgay, d.tuGio)!.toISOString(),
    hieuLucDen: parseDateTime(d.denNgay, d.denGio)!.toISOString(),
    trangThai,
  };
}

// What one order of `orderValue` would get, mirroring the server's rule (the server is the authority).
export function discountFor(d: Pick<VoucherDraft, "kind" | "giaTri" | "capped" | "giamToiDa" | "donToiThieu">, orderValue: number) {
  if (orderValue < d.donToiThieu) return 0;
  const raw = d.kind === "PHAN_TRAM" ? Math.round((orderValue * d.giaTri) / 100) : d.giaTri;
  const capped = d.kind === "PHAN_TRAM" && d.capped && d.giamToiDa > 0 ? Math.min(raw, d.giamToiDa) : raw;
  return Math.max(0, Math.min(capped, orderValue));
}

// How much of a shipping fee a free-shipping code covers, mirroring the server (the server is the authority).
export function shippingCover(d: Pick<VoucherDraft, "kind" | "giaTri" | "capped" | "giamToiDa">, fee: number) {
  if (fee <= 0 || d.giaTri <= 0) return 0;
  const amount = d.kind === "PHAN_TRAM" ? Math.round((fee * Math.min(d.giaTri, 100)) / 100) : d.giaTri;
  const capped = d.kind === "PHAN_TRAM" && d.capped && d.giamToiDa > 0 ? Math.min(amount, d.giamToiDa) : amount;
  return Math.min(capped, fee);
}

export function describeOffer(d: Pick<VoucherDraft, "kind" | "giaTri" | "capped" | "giamToiDa"> & { loai?: OfferType }) {
  if (d.loai === "FREESHIP") {
    if (d.kind === "SO_TIEN") return `Giảm ${formatVnd(d.giaTri)} phí vận chuyển`;
    return d.giaTri >= 100 ? "Miễn phí vận chuyển" : `Giảm ${d.giaTri}% phí vận chuyển`;
  }
  if (d.kind === "SO_TIEN") return `Giảm ${formatVnd(d.giaTri)}`;
  return `Giảm ${d.giaTri}%${d.capped ? `, tối đa ${formatVnd(d.giamToiDa)}` : ""}`;
}

export function offerOfRow(v: Raw) {
  return describeOffer({ loai: v.loaiUuDai === "FREESHIP" ? "FREESHIP" : "GIAM_GIA", kind: v.loaiGiam === "SO_TIEN" ? "SO_TIEN" : "PHAN_TRAM", giaTri: num(v.giaTri), capped: v.giamToiDa != null, giamToiDa: num(v.giamToiDa) });
}

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  ACTIVE: "Đang hoạt động",
  UPCOMING: "Sắp diễn ra",
  ENDED: "Đã hết hạn",
  EXHAUSTED: "Hết lượt",
  PAUSED: "Tạm dừng",
};
