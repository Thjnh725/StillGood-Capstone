export const SELLER_TABS = [
  "overview",
  "products",
  "lots",
  "orders",
  "expiry",
  "messages",
  "notifications",
  "finance",
  "vouchers",
  "reviews",
  "complaints",
  "stores",
] as const;

export type SellerTab = (typeof SELLER_TABS)[number];

export type SellerFormModal = "product" | "lot" | null;

export interface SellerRouteState {
  tab: SellerTab;
  lotProductId: number;
  orderId: number;
  modal: SellerFormModal;
  editingProductId: number;
  newLotProductId: number;
  lotId?: number;
  lotExpiry?: string;
}

const VALID_TABS = new Set<string>(SELLER_TABS);

function positiveInt(value: string | null): number {
  if (!value) return 0;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

export function normalizeSellerTab(value: unknown): SellerTab {
  const raw = typeof value === "string" ? value.trim() : "";
  if (raw === "revenue") return "finance";
  if (raw === "expiry") return "lots";
  return VALID_TABS.has(raw) ? (raw as SellerTab) : "overview";
}

export function parseSellerSearch(search: string): SellerRouteState {
  const params = new URLSearchParams(search);
  const tab = normalizeSellerTab(params.get("tab"));
  const form = params.get("form");
  const modal: SellerFormModal =
    form === "product" || form === "lot" ? form : null;
  const formProductId = positiveInt(params.get("productId"));

  return {
    tab,
    ...(tab === "lots" && positiveInt(params.get("lot")) ? { lotId: positiveInt(params.get("lot")) } : {}),
    ...(tab === "lots" && (params.get("tab") === "expiry" || params.has("expiry")) ? {
      lotExpiry: ["expired", "today", "1-3", "4-7", "8-14", "over14", "unknown", "near"].includes(params.get("expiry") || "") ? params.get("expiry")! : params.get("tab") === "expiry" ? "near" : "all",
    } : {}),
    lotProductId: tab === "lots" ? positiveInt(params.get("product")) : 0,
    orderId: tab === "orders" ? positiveInt(params.get("order")) : 0,
    modal,
    editingProductId: modal === "product" ? formProductId : 0,
    newLotProductId: modal === "lot" ? formProductId : 0,
  };
}

export function serializeSellerSearch(state: SellerRouteState): string {
  const params = new URLSearchParams();
  const hasDetail =
    (state.tab === "lots" && state.lotProductId > 0) ||
    (state.tab === "orders" && state.orderId > 0) ||
    state.modal !== null;

  if (state.tab !== "overview" || hasDetail) {
    params.set("tab", state.tab);
  }
  if (state.tab === "lots" && state.lotProductId > 0) {
    params.set("product", String(state.lotProductId));
  }
  if (state.tab === "lots" && state.lotId) params.set("lot", String(state.lotId));
  if (state.tab === "lots" && state.lotExpiry && state.lotExpiry !== "all") params.set("expiry", state.lotExpiry);
  if (state.tab === "orders" && state.orderId > 0) {
    params.set("order", String(state.orderId));
  }
  if (state.modal) {
    params.set("form", state.modal);
    const productId =
      state.modal === "product" ? state.editingProductId : state.newLotProductId;
    if (productId > 0) {
      params.set("productId", String(productId));
    }
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

export function sameSellerRoute(
  a: SellerRouteState,
  b: SellerRouteState,
): boolean {
  return (
    a.tab === b.tab &&
    a.lotProductId === b.lotProductId &&
    a.orderId === b.orderId &&
    a.modal === b.modal &&
    a.editingProductId === b.editingProductId &&
    a.newLotProductId === b.newLotProductId
    && (a.lotId || 0) === (b.lotId || 0)
    && (a.lotExpiry || "all") === (b.lotExpiry || "all")
  );
}

export function readHistoryDepth(historyState: unknown): number {
  if (!historyState || typeof historyState !== "object") return 0;
  const depth = (historyState as { __sgDepth?: unknown }).__sgDepth;
  return typeof depth === "number" && Number.isFinite(depth) && depth >= 0
    ? Math.floor(depth)
    : 0;
}

export function canNavigateBackInHistory(historyState: unknown): boolean {
  return readHistoryDepth(historyState) > 0;
}
