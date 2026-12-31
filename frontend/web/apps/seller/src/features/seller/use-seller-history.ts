"use client";
import type { Dispatch, SetStateAction } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { num, raw, request, type Raw, type Session } from "../../lib/api";
import {
  canNavigateBackInHistory,
  normalizeSellerTab,
  parseSellerSearch,
  readHistoryDepth,
  sameSellerRoute,
  serializeSellerSearch,
  type SellerRouteState,
} from "./seller-history";

type ModalType = "address" | "product" | "store" | "lot" | "password" | null;

type Dependencies = {
  session: Session | null;
  seller: boolean;
  sellerStore: number;
  sellerTab: string;
  setSellerTab: Dispatch<SetStateAction<string>>;
  sellerProducts: Raw[];
  lotProductFilter: Raw | null;
  applyLotProductFilter: Dispatch<SetStateAction<Raw | null>>;
  pendingLotProductId: number;
  setPendingLotProductId: Dispatch<SetStateAction<number>>;
  orderDetail: Raw | null;
  applyOrderDetail: Dispatch<SetStateAction<Raw | null>>;
  pendingOrderId: number;
  setPendingOrderId: Dispatch<SetStateAction<number>>;
  modal: ModalType;
  setModal: Dispatch<SetStateAction<ModalType>>;
  editingProductId: number;
  setEditingProductId: Dispatch<SetStateAction<number>>;
  newLotProductId: number;
  setNewLotProductId: Dispatch<SetStateAction<number>>;
  lotFocusId?: number;
  setLotFocusId?: Dispatch<SetStateAction<number>>;
  lotExpiryFilter?: string;
  setLotExpiryFilter?: Dispatch<SetStateAction<string>>;
};

export function useSellerHistory({
  session,
  seller,
  sellerStore,
  sellerTab,
  setSellerTab,
  sellerProducts,
  lotProductFilter,
  applyLotProductFilter,
  pendingLotProductId,
  setPendingLotProductId,
  orderDetail,
  applyOrderDetail,
  pendingOrderId,
  setPendingOrderId,
  modal,
  setModal,
  editingProductId,
  setEditingProductId,
  newLotProductId,
  setNewLotProductId,
  lotFocusId = 0, setLotFocusId, lotExpiryFilter = "all", setLotExpiryFilter,
}: Dependencies) {
  const initialRef = useRef<SellerRouteState | null>(null);
  if (initialRef.current === null) {
    initialRef.current = parseSellerSearch(
      typeof window !== "undefined" ? window.location.search : "",
    );
  }
  const lastRouteRef = useRef<SellerRouteState>(initialRef.current);
  const replaceNextRef = useRef(false);
  const restoringRouteRef = useRef<SellerRouteState | null>(null);
  const productCacheRef = useRef<Map<number, Raw>>(new Map());
  const latestProductsRef = useRef<Raw[]>(sellerProducts);
  latestProductsRef.current = sellerProducts;

  const formModal = modal === "product" || modal === "lot" ? modal : null;
  const activeLotProductId =
    num(lotProductFilter?.maSanPham) || pendingLotProductId;
  const activeOrderId =
    num(raw(orderDetail?.order).maDonHang) || pendingOrderId;

  const currentRoute = useMemo<SellerRouteState>(() => {
    const tab = normalizeSellerTab(sellerTab);
    return {
      tab,
      ...(tab === "lots" && lotFocusId ? { lotId: lotFocusId } : {}),
      ...(tab === "lots" && lotExpiryFilter !== "all" ? { lotExpiry: lotExpiryFilter } : {}),
      lotProductId: tab === "lots" ? activeLotProductId : 0,
      orderId: tab === "orders" ? activeOrderId : 0,
      modal: formModal,
      editingProductId: formModal === "product" ? editingProductId : 0,
      newLotProductId: formModal === "lot" ? newLotProductId : 0,
    };
  }, [
    sellerTab,
    lotFocusId, lotExpiryFilter,
    activeLotProductId,
    activeOrderId,
    formModal,
    editingProductId,
    newLotProductId,
  ]);

  // Cache known product rows so Back/Forward stays snappy across pages.
  useEffect(() => {
    for (const p of sellerProducts) {
      const id = num(p.maSanPham);
      if (id > 0) productCacheRef.current.set(id, p);
    }
    if (lotProductFilter) {
      const id = num(lotProductFilter.maSanPham);
      if (id > 0) productCacheRef.current.set(id, lotProductFilter);
    }
  }, [sellerProducts, lotProductFilter]);

  // Hydrate pending lot product filter once store products are loaded (e.g. F5 on ?tab=lots&product=X).
  useEffect(() => {
    if (!pendingLotProductId || !sellerStore) return;
    const match = sellerProducts.find(
      (p) =>
        num(p.maSanPham) === pendingLotProductId &&
        num(p.maCuaHang) === sellerStore,
    );
    const cached = productCacheRef.current.get(pendingLotProductId);
    const resolved =
      match ?? (cached && num(cached.maCuaHang) === sellerStore ? cached : undefined);
    if (resolved) {
      applyLotProductFilter(resolved);
      setPendingLotProductId(0);
    } else if (sellerProducts.length > 0) {
      setPendingLotProductId(0);
    }
  }, [
    pendingLotProductId,
    sellerProducts,
    sellerStore,
    applyLotProductFilter,
    setPendingLotProductId,
  ]);

  // Hydrate pending order detail on refresh or Back/Forward to ?tab=orders&order=X.
  useEffect(() => {
    if (!pendingOrderId || !session || !seller) return;
    let alive = true;
    request(`/api/orders/${pendingOrderId}`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
      .then((res) => {
        if (!alive) return;
        applyOrderDetail(raw(res));
        setPendingOrderId(0);
      })
      .catch(() => {
        if (alive) setPendingOrderId(0);
      });
    return () => {
      alive = false;
    };
  }, [pendingOrderId, session, seller, applyOrderDetail, setPendingOrderId]);

  // Ensure initial history entry carries state metadata and subscribe to browser Back/Forward.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const existingDepth = readHistoryDepth(window.history.state);
    const baseState =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};
    window.history.replaceState(
      { ...baseState, __sgSeller: lastRouteRef.current, __sgDepth: existingDepth },
      "",
      window.location.href,
    );

    function onPopState() {
      const next = parseSellerSearch(window.location.search);
      restoringRouteRef.current = next;
      lastRouteRef.current = next;
      replaceNextRef.current = false;

      setSellerTab(next.tab);
      setLotFocusId?.(next.lotId || 0);
      setLotExpiryFilter?.(next.lotExpiry || "all");
      setModal(next.modal);
      setEditingProductId(next.editingProductId);
      setNewLotProductId(next.newLotProductId);

      if (next.lotProductId > 0) {
        const cached =
          latestProductsRef.current.find(
            (p) => num(p.maSanPham) === next.lotProductId,
          ) ?? productCacheRef.current.get(next.lotProductId);
        if (cached) {
          applyLotProductFilter(cached);
          setPendingLotProductId(0);
        } else {
          applyLotProductFilter(null);
          setPendingLotProductId(next.lotProductId);
        }
      } else {
        applyLotProductFilter(null);
        setPendingLotProductId(0);
      }

      if (next.orderId > 0) {
        setPendingOrderId((current) => {
          void current;
          return next.orderId;
        });
        applyOrderDetail((old) =>
          num(raw(old?.order).maDonHang) === next.orderId ? old : null,
        );
      } else {
        applyOrderDetail(null);
        setPendingOrderId(0);
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [
    setSellerTab,
    setModal,
    setEditingProductId,
    setNewLotProductId,
    setLotFocusId, setLotExpiryFilter,
    applyLotProductFilter,
    setPendingLotProductId,
    applyOrderDetail,
    setPendingOrderId,
  ]);

  // Push new browser history entries whenever Seller route state changes via in-app interactions.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (restoringRouteRef.current) {
      // A popstate can arrive before an earlier render's effect is flushed.
      // Never push that stale route back on top of the destination.
      if (sameSellerRoute(restoringRouteRef.current, currentRoute)) {
        restoringRouteRef.current = null;
        lastRouteRef.current = currentRoute;
      }
      return;
    }
    if (sameSellerRoute(lastRouteRef.current, currentRoute)) return;
    lastRouteRef.current = currentRoute;

    const search = serializeSellerSearch(currentRoute);
    const nextUrl = `${window.location.pathname}${search}${window.location.hash}`;
    const currentDepth = readHistoryDepth(window.history.state);
    const replace = replaceNextRef.current;
    replaceNextRef.current = false;

    if (replace) {
      window.history.replaceState(
        { __sgSeller: currentRoute, __sgDepth: currentDepth },
        "",
        nextUrl,
      );
    } else {
      window.history.pushState(
        { __sgSeller: currentRoute, __sgDepth: currentDepth + 1 },
        "",
        nextUrl,
      );
    }
  }, [currentRoute]);

  const markReplaceHistory = useCallback(() => {
    replaceNextRef.current = true;
  }, []);

  const goBack = useCallback((fallback: () => void) => {
    if (
      typeof window !== "undefined" &&
      canNavigateBackInHistory(window.history.state)
    ) {
      window.history.back();
      return;
    }
    fallback();
  }, []);

  return { goBack, markReplaceHistory };
}
