export { apiTime, formatApiDate, formatApiDateTime, formatEtaWindow, parseApiDate } from "./datetime.ts";
import { uploadToAzure, type UploadContainer } from "./image-upload.ts";
export type { UploadContainer } from "./image-upload.ts";
export type Raw = Record<string, unknown>;
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Raw;
  constructor(message: string, status: number, code?: string, details?: Raw) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
/** Carries one message per invalid field, so a form can show each error next to its own input. */
export class FieldError extends Error {
  readonly fields: Record<string, string>;
  constructor(fields: Record<string, string>) {
    super(Object.values(fields)[0] || "Vui lòng kiểm tra lại thông tin.");
    this.name = "FieldError";
    this.fields = fields;
  }
}
export type Product = {
  id: number;
  storeId: number;
  name: string;
  category: string;
  categoryId: number;
  original: number;
  price: number | null;
  discount: number;
  image: string;
  description: string;
  unit: string;
  brand?: string;
  images: string[];
  lots: Lot[];
  rating: number;
  reviewCount: number;
  soldCount: number;
};
export type Lot = {
  expiryKind?: string;
  expiryLabelDate?: string;
  expiryPolicy?: string;
  availableUntil?: string;
  id: number;
  expiry: string;
  stock: number;
  price: number;
  discount: number;
};
export type Store = {
  id: number;
  name: string;
  address: string;
  image: string;
  description: string;
  status?: string;
  rejectionReason?: string;
  taxCode?: string;
  licenseImage?: string;
  hotline?: string;
  hours?: string;
  latitude?: number | null;
  longitude?: number | null;
  joinedAt?: string;
  productCount?: number;
  locked?: boolean;
  lockedUntil?: string;
  categories?: { id: number; name: string; count: number }[];
};
export type Session = {
  accessToken: string;
  fullName: string;
  role: string;
  expiresAt: string;
};
export type CartLine = {
  lotId: number;
  productId: number;
  storeId: number;
  storeName: string;
  name: string;
  image: string;
  quantity: number;
  price: number;
  originalPrice: number;
  discount: number;
  expiry?: string;
  available: boolean;
  pickupDeadline?: string;
  weightGrams?: number;
};
// Spelled out with the letter "đ" instead of Intl's "₫" currency sign — many
// display fonts (incl. ours) don't carve that glyph, so the browser falls
// back to a different font just for it and it visibly clashes with the digits.
export const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(n)} đ`;
export const compactCount = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n);
export const raw = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
export const str = (v: unknown) => (v == null ? "" : String(v));
export const num = (v: unknown) => Number(v) || 0;
export function list(v: unknown): Raw[] {
  if (Array.isArray(v)) return v.map(raw);
  const r = raw(v);
  return listValue(r.items ?? r.data ?? r.result);
}
function listValue(v: unknown): Raw[] {
  return Array.isArray(v) ? v.map(raw) : [];
}
export const label: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  INACTIVE: "Tạm ngưng",
  DRAFT: "Bản nháp",
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  REQUIRES_UPDATE: "Cần bổ sung hồ sơ",
  PENDING_PAYMENT: "Chờ thanh toán",
  PENDING_CONFIRMATION: "Chờ cửa hàng xác nhận",
  CONFIRMED: "Đã xác nhận",
  PREPARING: "Đang chuẩn bị hàng",
  READY_FOR_PICKUP: "Chờ khách đến nhận hàng",
  READY_FOR_DELIVERY: "Chờ bàn giao cho đơn vị vận chuyển",
  SHIPPING: "Đang giao hàng",
  RETURN_PENDING: "Đang hoàn hàng về cửa hàng",
  RETURNED: "Đã hoàn hàng",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
  UNPAID: "Chưa thanh toán",
  PAID: "Đã thanh toán",
  SOLD_OUT: "Hết hàng",
  EXPIRED: "Đã hết hạn",
  SAME_DAY: "Trong ngày",
  URGENT: "Cận hạn",
  MEDIUM: "Còn 7 ngày",
  LIGHT: "Còn 14 ngày",
  NORMAL: "Bình thường",
  SUBMITTED: "Đã gửi",
  NEEDS_EVIDENCE: "Cần bổ sung bằng chứng",
  AWAITING_SELLER: "Chờ người bán phản hồi",
  IN_REVIEW: "Đang xác minh",
  ACCEPTED: "Đã chấp nhận",
  APPEALED: "Người bán kháng nghị",
  RESOLVING: "Đang giải quyết",
  RESOLVED: "Đã giải quyết",
  CLOSED: "Đã đóng",
  DISPOSED: "Đã xử lý",
  WAITING_ASSIGNMENT: "Chờ gán đơn vị vận chuyển",
  ASSIGNED: "Đã tạo vận đơn",
  DELIVERY_FAILED: "Giao hàng chưa thành công",
  RESCHEDULED: "Hẹn giao lại",
  RETURNING: "Đang hoàn hàng",
  OUT_FOR_DELIVERY: "Đang giao đến người nhận",
  PICKED_UP: "Đã lấy hàng",
  IN_TRANSIT: "Đang trên đường giao",
  DELIVERED: "Đã giao hàng",
  FAILED: "Giao thất bại",
};
let session: Session | null = null;
let sessionApiBase: string | null = null;
let refreshPromise: Promise<Session | null> | null = null;
let sessionVersion = 0;

export function setSession(value: Session | null) {
  sessionVersion++;
  session = value;
  sessionApiBase = value ? apiBase() : null;
  if (typeof window === "undefined") return;
  try {
    const key = `stillgood:session:${apiBase()}`;
    if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* Storage may be disabled; keep the current in-memory session. */
  }
  window.dispatchEvent?.(new Event("stillgood:session-updated"));
}

/**
 * Performs silent background token refresh using HttpOnly cookie with single-flight mutex.
 */
export async function performSilentRefresh(): Promise<Session | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const version = sessionVersion;
    try {
      const base = apiBase();
      if (!base) return null;
      const res = await fetch(`${base}/api/auth/refresh`, {
        method: "POST",
        headers: { Accept: "application/json", "X-StillGood-Client": "web" },
        credentials: "include",
        signal: AbortSignal.timeout(30000),
      });
      if (version !== sessionVersion) return session;
      if (!res.ok) {
        if (res.status !== 401 && res.status !== 404)
          throw new Error("Chưa thể gia hạn phiên. Vui lòng thử lại.");
        return null;
      }
      const data = (await res.json().catch(() => null)) as Raw;
      if (version !== sessionVersion) return session;
      if (!data || typeof data.accessToken !== "string" || !data.accessToken.trim()) {
        throw new Error("Máy chủ trả về phiên đăng nhập không hợp lệ.");
      }
      const s: Session = {
        accessToken: str(data.accessToken),
        fullName: str(data.fullName),
        role: str(data.role),
        expiresAt: str(data.expiresAt),
      };
      setSession(s);
      return s;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export function restoreSession(): Session | null {
  if (typeof window === "undefined") return null;
  if (session && sessionApiBase === apiBase() && Date.parse(session.expiresAt) > Date.now()) {
    return session;
  }
  try {
    const key = `stillgood:session:${apiBase()}`;
    const saved = raw(JSON.parse(window.sessionStorage.getItem(key) || "null"));
    if (
      typeof saved.accessToken !== "string" ||
      !saved.accessToken.trim() ||
      typeof saved.fullName !== "string" ||
      typeof saved.role !== "string" ||
      !["Buyer", "Seller", "Staff", "Admin"].includes(saved.role) ||
      typeof saved.expiresAt !== "string" ||
      !(Date.parse(saved.expiresAt) > Date.now())
    ) {
      window.sessionStorage.removeItem(key);
      if (sessionApiBase === apiBase()) {
        session = null;
        sessionApiBase = null;
      }
      return null;
    }
    const restored: Session = {
      accessToken: saved.accessToken,
      fullName: saved.fullName,
      role: saved.role,
      expiresAt: saved.expiresAt,
    };
    session = restored;
    sessionApiBase = apiBase();
    return restored;
  } catch {
    try {
      window.sessionStorage.removeItem(`stillgood:session:${apiBase()}`);
    } catch {}
    if (sessionApiBase === apiBase()) {
      session = null;
      sessionApiBase = null;
    }
    return null;
  }
}

/**
 * Restores session asynchronously via HttpOnly cookie if in-memory/sessionStorage has expired.
 */
export async function restoreSessionAsync(): Promise<Session | null> {
  const current = restoreSession();
  if (current) return current;
  return performSilentRefresh().catch(() => null);
}
/** Reads process.env.NEXT_PUBLIC_* — reliable in the Next-style buyer app
 * (both client and vinext's SSR module runner). The two standalone Vite SPAs
 * don't rely on this at all: their own main.tsx (unambiguously inside each
 * app's own Vite root, where import.meta.env injection is reliable — unlike
 * this file, which lives outside both apps' roots) sets
 * window.__STILLGOOD_API_URL__ before anything else runs, and apiBase()
 * checks that first. Deliberately does NOT read import.meta.env here:
 * vinext's SSR module runner throws on any *dynamic* `import.meta.env[key]`
 * access, even one that's never reached at runtime, so this file — shared
 * by all three apps — can't contain that pattern at all. Each key is read
 * via a literal `process.env.X` expression (not `process.env[key]`): the
 * static buyer build's `vite.static.config.ts` inlines values via Vite's
 * `define`, which only matches literal property-access text, not a
 * dynamic/bracketed lookup — and for that same reason this can't guard with
 * `typeof process === "undefined"` either, since `process` (bare, with no
 * `.env.X` suffix) is never part of what `define` replaces, so that guard
 * would always read as true in the static build and mask the already-
 * inlined literal below it. */
function envVar(
  key: "NEXT_PUBLIC_API_URL" | "NEXT_PUBLIC_SELLER_URL" | "NEXT_PUBLIC_CDN_BASE_URL",
): string | undefined {
  switch (key) {
    case "NEXT_PUBLIC_API_URL":
      return process.env.NEXT_PUBLIC_API_URL;
    case "NEXT_PUBLIC_SELLER_URL":
      return process.env.NEXT_PUBLIC_SELLER_URL;
    case "NEXT_PUBLIC_CDN_BASE_URL":
      return process.env.NEXT_PUBLIC_CDN_BASE_URL;
  }
}
export function apiBase() {
  const fromWindow =
    typeof window !== "undefined"
      ? (window as unknown as { __STILLGOOD_API_URL__?: string })
          .__STILLGOOD_API_URL__
      : undefined;
  return (fromWindow?.trim() || envVar("NEXT_PUBLIC_API_URL")?.trim() || "")
    .replace(/\/+$/, "");
}
export function cdnBase() {
  if (typeof window !== "undefined") {
    const fromWindow = (
      window as unknown as { __STILLGOOD_CDN_URL__?: string }
    ).__STILLGOOD_CDN_URL__;
    if (fromWindow !== undefined) {
      return fromWindow.replace(/\/$/, "");
    }
  }
  return (envVar("NEXT_PUBLIC_CDN_BASE_URL") || "").replace(
    /\/$/,
    "",
  );
}
/**
 * Resolves an image URL or blob key into a fully qualified image URL using Hybrid Image Delivery:
 * - Preserves valid absolute URLs (http://, https://) including external CDNs (Shopee, Lazada, Unsplash) and data: URIs.
 * - When CDN is configured (NEXT_PUBLIC_CDN_BASE_URL), directly routes verified public assets (products/*, product-images/*, store-images/*, etc.) to CDN.
 * - Keeps sensitive documents (private/*, seller/*, CCCD, GPKD, pod/*) routed through API proxy (/api/files/images/...) for authorization.
 * - Gracefully falls back to API proxy if CDN is not configured or disabled.
 * - Prevents duplicate path concatenation if the path already starts with /api/files/images/.
 */
export function resolveImageUrl(src?: string | null): string {
  if (!src) return "";
  const trimmed = src.trim();
  if (!trimmed) return "";

  // 1. Giữ nguyên URL tuyệt đối http://, https://, protocol-relative //, data: và blob: hợp lệ (ảnh ngoài như Shopee hoặc preview ảnh local không bị nối sai)
  if (/^(https?:|data:|blob:|\/\/)/i.test(trimmed)) {
    return trimmed;
  }

  const base = apiBase();
  const cdn = cdnBase();

  // 2. Chuẩn hóa đường dẫn chứa /api/files/images/
  let cleanKey = trimmed;
  if (cleanKey.startsWith("/api/files/images/")) {
    cleanKey = cleanKey.slice("/api/files/images/".length);
  } else if (cleanKey.startsWith("api/files/images/")) {
    cleanKey = cleanKey.slice("api/files/images/".length);
  } else {
    cleanKey = cleanKey.replace(/^\/+/, "");
  }

  if (!cleanKey) return "";

  // Mã hóa an toàn các phân đoạn đường dẫn mà không làm hỏng dấu /
  const encodedKey = cleanKey
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      try {
        return encodeURIComponent(decodeURIComponent(segment));
      } catch {
        return encodeURIComponent(segment);
      }
    })
    .join("/");

  // 3. Phân loại tài nguyên:
  // Tài liệu nhạy cảm hoặc cần xác thực người dùng (CCCD, GPKD, bằng chứng POD, private uploads) luôn đi qua API proxy:
  const isSensitiveOrPrivate =
    /^(private|seller|buyer|admin|staff|shipper|pod)\//i.test(cleanKey);

  // Tài sản công khai an toàn cho phép phân phối trực tiếp từ Azure Blob / CDN:
  const isPublicAsset =
    /^(products|product-images|variant-images|store-images|review-images)\//i.test(
      cleanKey,
    );

  // Nếu có CDN và là tài nguyên công khai an toàn, tải trực tiếp từ CDN:
  if (cdn && isPublicAsset && !isSensitiveOrPrivate) {
    return `${cdn}/${encodedKey}`;
  }

  // Mặc định hoặc tài liệu riêng tư: đi qua API proxy để kiểm tra quyền và cache
  return `${base}/api/files/images/${encodedKey}`;
}
/** Kênh người bán now lives in a separate app on its own origin. */
export function sellerUrl() {
  return (
    envVar("NEXT_PUBLIC_SELLER_URL") || "http://localhost:5174"
  ).replace(/\/$/, "");
}
export function chatHubUrl() {
  return `${apiBase()}/hubs/chat`;
}
export function accessToken() {
  return session?.accessToken;
}
export const API_TIMEOUT_MS = 30_000;

function createRequestSignal(callerSignal?: AbortSignal | null): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => {
    try {
      timeoutCtrl.abort(
        new DOMException("The operation timed out.", "TimeoutError"),
      );
    } catch {
      timeoutCtrl.abort();
    }
  }, API_TIMEOUT_MS);

  if (!callerSignal) {
    return {
      signal: timeoutCtrl.signal,
      cleanup: () => clearTimeout(timer),
    };
  }

  if (callerSignal.aborted) {
    clearTimeout(timer);
    return {
      signal: callerSignal,
      cleanup: () => {},
    };
  }

  if (
    typeof (
      AbortSignal as unknown as {
        any?: (signals: AbortSignal[]) => AbortSignal;
      }
    ).any === "function"
  ) {
    const anySignal = (
      AbortSignal as unknown as {
        any: (signals: AbortSignal[]) => AbortSignal;
      }
    ).any([callerSignal, timeoutCtrl.signal]);
    return {
      signal: anySignal,
      cleanup: () => clearTimeout(timer),
    };
  }

  const combinedCtrl = new AbortController();
  const onCallerAbort = () => {
    clearTimeout(timer);
    try {
      combinedCtrl.abort(callerSignal.reason);
    } catch {
      combinedCtrl.abort();
    }
  };
  const onTimeout = () => {
    try {
      combinedCtrl.abort(timeoutCtrl.signal.reason);
    } catch {
      combinedCtrl.abort();
    }
  };

  callerSignal.addEventListener("abort", onCallerAbort, { once: true });
  timeoutCtrl.signal.addEventListener("abort", onTimeout, { once: true });

  return {
    signal: combinedCtrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal.removeEventListener("abort", onCallerAbort);
      timeoutCtrl.signal.removeEventListener("abort", onTimeout);
    },
  };
}

export function request(path: string, options: RequestInit = {}) {
  return requestInternal(path, options, false);
}

/** Public catalog reads need neither a session nor an Authorization preflight. */
export function publicRequest(path: string, options: RequestInit = {}) {
  return requestInternal(path, options, true);
}

async function requestInternal(path: string, options: RequestInit, anonymous: boolean, retried = false): Promise<unknown> {
  const base = apiBase();
  if (!base)
    throw new Error("Chưa cấu hình kết nối API. Xem hướng dẫn trong README.");
  const { signal, cleanup } = createRequestSignal(options.signal);
  const requestedSession = session;
  let response: Response;
  try {
    response = await fetch(base + path, {
      ...options,
      credentials: anonymous ? "omit" : "include",
      headers: {
        Accept: "application/json",
        ...(!anonymous ? { "X-StillGood-Client": "web" } : {}),
        ...(options.body && !(options.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...(!anonymous && session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        ...options.headers,
      },
      signal,
    });
  } catch (err: unknown) {
    if (err && typeof err === "object") {
      const name = (err as { name?: string }).name;
      if (name === "TimeoutError") {
        throw new Error(
          "Yêu cầu quá thời gian chờ (30 giây). Vui lòng thử lại sau.",
        );
      }
      if (name === "AbortError") {
        throw new Error("Yêu cầu đã bị hủy.");
      }
    }
    throw new Error(
      "Không kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại nhé.",
    );
  } finally {
    cleanup();
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const r = raw(data);
    const errors = Object.values(raw(r.errors)).flat().join(" ");
    if (response.status === 401 && !anonymous) {
      const isAuthEndpoint =
        path.startsWith("/api/auth/login") ||
        path.startsWith("/api/auth/refresh") ||
        path.startsWith("/api/auth/logout");

      if (!isAuthEndpoint && !retried) {
        // An older request must never clear a newer login or refreshed session.
        if (session !== requestedSession) {
          if (session) return requestInternal(path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${session.accessToken}` } }, anonymous, true);
        } else {
          const refreshed = await performSilentRefresh();
          if (refreshed) {
            return requestInternal(path, {
              ...options,
              headers: {
                ...options.headers,
                Authorization: `Bearer ${refreshed.accessToken}`,
              },
            }, anonymous, true);
          }
          if (requestedSession && session === requestedSession) {
            setSession(null);
            if (typeof window !== "undefined")
              window.dispatchEvent(new Event("stillgood:expired"));
          }
        }
      }
      if (!isAuthEndpoint && retried && requestedSession && session === requestedSession) {
        setSession(null);
        if (typeof window !== "undefined") window.dispatchEvent(new Event("stillgood:expired"));
      }
    }
    if (response.status === 422 && r && r.errors && typeof r.errors === "object") {
      const fieldErrors: Record<string, string> = {};
      for (const [key, val] of Object.entries(r.errors as Record<string, unknown>)) {
        if (Array.isArray(val) && val.length > 0) {
          fieldErrors[key] = String(val[0]);
        } else if (typeof val === "string") {
          fieldErrors[key] = val;
        }
      }
      if (Object.keys(fieldErrors).length > 0) {
        throw new FieldError(fieldErrors);
      }
    }
    throw new ApiError(
      errors ||
        str(r.message ?? r.title) ||
        (response.status === 403
          ? path.startsWith("/api/addresses")
            ? "Phiên đăng nhập không có quyền quản lý địa chỉ nhận hàng. Vui lòng đăng xuất và đăng nhập lại bằng tài khoản người mua."
            : "Tài khoản hiện tại không có quyền thực hiện thao tác này."
          : "") ||
        `Yêu cầu thất bại (${response.status}).`,
      response.status,
      str(r.code) || undefined,
      r.details ? raw(r.details) : undefined,
    );
  }
  return data;
}
export const send = (path: string, method: string, body: unknown) =>
  request(path, { method, body: JSON.stringify(body) });
export async function uploadImage(file: File, container: UploadContainer | "private-documents" = "product-images") {
  const isPrivate = container === "private-documents" || container === "complaint-images";
  if (!isPrivate && !file.type.startsWith("video/")) return uploadToAzure(file, container, request);
  const body = new FormData();
  body.append("file", file);
  const result = raw(
    await request(`/api/files/images?isPrivate=${isPrivate}`, { method: "POST", body }),
  );
  const url = str(result.url);
  if (!url) throw new Error("Máy chủ tải ảnh lên nhưng không trả về URL.");
  return url;
}
export function product(
  v: Raw,
  categories: Raw[] = [],
  soldCount = 0,
  anhPhu: string[] = [],
): Product {
  const cid = num(v.maDanhMuc ?? v.categoryId);
  const cover = str(v.hinhAnh ?? v.image);
  const bestPrice =
    v.giaHienTai != null
      ? num(v.giaHienTai)
      : v.price != null
        ? num(v.price)
        : null;
  const bestDiscount =
    v.phanTramGiamGia != null
      ? num(v.phanTramGiamGia)
      : v.discount != null
        ? num(v.discount)
        : 0;

  // Lô tốt nhất từ summary nếu có hoặc danh sách lots đầy đủ
  let lotsList: Lot[] = [];
  if (Array.isArray(v.lots) && v.lots.length > 0) {
    lotsList = list(v.lots).map((x) => ({
      id: num(x.maLo ?? x.id),
      expiry: str(x.hanSuDung ?? x.expiry),
      expiryKind: str(x.loaiHanSuDung), expiryLabelDate: str(x.ngayHanSuDungTrenNhan), expiryPolicy: str(x.maChinhSachHanSuDung),
      stock: num(x.soLuongTon ?? x.stock),
      price: num(raw(x.price).giaBan ?? x.price ?? bestPrice ?? 0),
      discount: num(raw(x.price).phanTramGiam ?? x.discount ?? bestDiscount),
    }));
  } else if (v.bestLot && typeof v.bestLot === "object") {
    const bl = raw(v.bestLot);
    lotsList = [
      {
        id: num(bl.id ?? bl.maLo),
        expiry: str(bl.expiry ?? bl.hanSuDung),
        expiryKind: str(bl.loaiHanSuDung), expiryLabelDate: str(bl.ngayHanSuDungTrenNhan), expiryPolicy: str(bl.maChinhSachHanSuDung),
        availableUntil: str(bl.availableUntil) || undefined,
        stock: num(bl.stock ?? bl.soLuongTon),
        price: num(bl.price ?? bestPrice ?? 0),
        discount: num(bl.discount ?? bestDiscount),
      },
    ];
  }

  return {
    id: num(v.maSanPham ?? v.id),
    storeId: num(v.maCuaHang ?? v.storeId),
    name: str(v.tenSanPham ?? v.name),
    category:
      str(v.tenDanhMuc ?? v.category) ||
      str(
        categories.find((c) => num(c.maDanhMuc ?? c.id) === cid)?.tenDanhMuc ??
          categories.find((c) => num(c.maDanhMuc ?? c.id) === cid)?.name,
      ) ||
      "Khác",
    categoryId: cid,
    original: num(v.giaGoc ?? v.original),
    price: bestPrice,
    discount: bestDiscount,
    image: cover,
    description: str(v.moTa ?? v.description),
    unit: str(v.donViTinh ?? v.unit) || "Hộp",
    brand: str(v.thuongHieu ?? v.brand) || undefined,
    images: [cover, ...anhPhu].filter(Boolean),
    lots: lotsList,
    rating: num(v.diemDanhGiaTrungBinh ?? v.rating),
    reviewCount: num(v.soLuotDanhGia ?? v.reviewCount),
    soldCount: soldCount || num(v.soldCount),
  };
}
export function store(v: Raw): Store {
  const coordinate = (value: unknown, limit: number) => {
    if (
      value == null ||
      (typeof value !== "number" && typeof value !== "string") ||
      String(value).trim() === ""
    )
      return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
  };
  return {
    id: num(v.maCuaHang),
    name: str(v.tenCuaHang),
    address: str(v.diaChi),
    image: str(v.hinhAnh),
    description: str(v.moTa),
    status: str(v.trangThaiXetDuyet),
    rejectionReason: str(v.lyDoTuChoi) || undefined,
    taxCode: str(v.maSoThue) || undefined,
    licenseImage: str(v.hinhAnhGiayPhep) || undefined,
    hotline: str(v.hotline) || undefined,
    hours: str(v.gioLamViec) || undefined,
    latitude: coordinate(v.viDo, 90),
    longitude: coordinate(v.kinhDo, 180),
    joinedAt: str(v.ngayThamGia),
    productCount: v.soSanPham == null ? undefined : num(v.soSanPham),
    locked: v.tamKhoa === true ? true : undefined,
    lockedUntil: str(v.khoaDen) || undefined,
    categories: list(v.danhMuc).map((c) => ({
      id: num(c.maDanhMuc),
      name: str(c.tenDanhMuc),
      count: num(c.soSanPham),
    })),
  };
}
export function cart(v: unknown): CartLine[] {
  return list(v).map((x) => ({
    lotId: num(x.maLo),
    productId: num(x.maSanPham),
    storeId: num(x.maCuaHang),
    storeName: str(x.tenCuaHang) || "Cửa hàng",
    name: str(x.tenSanPham),
    image: str(x.hinhAnh),
    quantity: num(x.soLuong),
    price: num(raw(x.price).giaBan),
    originalPrice: num(raw(x.price).giaGoc),
    discount: num(raw(x.price).phanTramGiam),
    expiry: str(x.hanSuDung) || undefined,
    available: x.available === true,
    pickupDeadline: str(x.hanNhanToiDa) || undefined,
    weightGrams: x.trongLuongGram == null ? undefined : num(x.trongLuongGram),
  }));
}
export const image = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=85`;
