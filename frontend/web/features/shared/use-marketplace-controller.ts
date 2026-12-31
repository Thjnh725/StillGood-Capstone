"use client";
import { FieldError, type CartLine } from "../../lib/api";
import { resolveCatalogCategory } from "../../lib/catalog-categories";
import { usePrivateData } from "../account/use-private-data";
import { usePrivateRefresh } from "../account/use-private-refresh";
import { useAuthActions } from "../auth/use-auth-actions";
import { useSessionLifecycle } from "../auth/use-session-lifecycle";
import { useCartActions } from "../cart/use-cart-actions";
import { enrich } from "../catalog/catalog-api";
import { useCatalog } from "../catalog/use-catalog";
import { useAvailableProducts } from "../catalog/use-available-products";
import { useCatalogRestore } from "../catalog/use-catalog-restore";
import { useCategoryLabels } from "../catalog/use-category-labels";
import { useCategoryOptions } from "../catalog/use-category-options";
import { useProductDetail } from "../catalog/use-product-detail";
import { useOrderActions } from "../orders/use-order-actions";
import { usePayosReturn } from "../orders/use-payos-return";
import { useOrderDetail } from "../orders/use-order-detail";
import { useSellerReports } from "../seller/use-seller-reports";
import { useSellerSession } from "../seller/use-seller-session";
import { useSellerTab } from "../seller/use-seller-tab";
import { useEditActions } from "./use-edit-actions";
import { useMarketplaceState } from "./use-marketplace-state";
import { useNavigationReset } from "./use-navigation-reset";
import { useNoticeTimeout } from "./use-notice-timeout";

export function useMarketplaceController() {
  const state = useMarketplaceState();
  const {
    session,
    favorites,
    setFavorites,
    favoritesOnly,
    products,
    stores,
    sellerStores,
    setSellerStores,
    cartRows,
    deselectedLots,
    busy,
    setBusy,
    setError,
    setFieldErrors,
  } = state;
  // HMR can preserve a selection after its category button has been removed.
  // Use the same visibility policy for filtering and the displayed selection.
  const category = resolveCatalogCategory(state.category);

  useCatalogRestore({ ...state });

  const seller = session?.role === "Seller";
  const hasSellerStore =
    state.sellerStoresToken === session?.accessToken && sellerStores.length > 0;
  const cartCount = cartRows.reduce((n, x) => n + x.quantity, 0);
  const selectedLots = cartRows
    .filter((x) => !deselectedLots.includes(x.lotId))
    .map((x) => x.lotId);
  const cartTotal = cartRows
    .filter((x) => selectedLots.includes(x.lotId))
    .reduce((n, x) => n + x.quantity * x.price, 0);
  const cartGroups = Array.from(
    cartRows
      .reduce((groups, line) => {
        const store = stores.find((s) => s.id === line.storeId);
        const current = groups.get(line.storeId) || {
          storeId: line.storeId,
          storeName: line.storeName,
          storeAddress: store?.address || "",
          storeLatitude: store?.latitude ?? null,
          storeLongitude: store?.longitude ?? null,
          items: [] as CartLine[],
        };
        current.items.push(line);
        groups.set(line.storeId, current);
        return groups;
      }, new Map<number, { storeId: number; storeName: string; storeAddress: string; storeLatitude: number | null; storeLongitude: number | null; items: CartLine[] }>())
      .values(),
  );
  useSessionLifecycle({ ...state });
  // Must run after useSessionLifecycle: it restores the session from
  // sessionStorage, and this fetch needs accessToken() to already be set
  // or a fresh page load (e.g. a direct link to /don-hang/:id) fires the
  // request before auth is ready and gets a 401 with no retry.
  useOrderDetail({
    path: state.path,
    setOrderDetail: state.setOrderDetail,
    setOrderDetailLoading: state.setOrderDetailLoading,
    setOrderDetailError: state.setOrderDetailError,
  });
  useNoticeTimeout({ ...state });
  useSellerTab({ ...state, seller, hasSellerStore });
  useNavigationReset({ ...state });
  function favorite(id: number) {
    setFavorites((old) => {
      const next = old.includes(id)
        ? old.filter((x) => x !== id)
        : [...old, id];
      localStorage.setItem("stillgood:favorites", JSON.stringify(next));
      return next;
    });
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setFieldErrors({});
    try {
      await fn();
    } catch (e) {
      if (e instanceof FieldError) setFieldErrors(e.fields);
      else
        setError(
          e instanceof Error ? e.message : "Có lỗi xảy ra. Vui lòng thử lại.",
        );
    } finally {
      setBusy(false);
    }
  }

  useCatalog({ ...state });
  useCategoryOptions({ ...state });
  useCategoryLabels({ ...state });
  const { refreshPrivate } = usePrivateData({
    ...state,
    seller,
    setStores: setSellerStores,
  });
  usePrivateRefresh({ ...state, perform, refreshPrivate });
  usePayosReturn(session, refreshPrivate, setError);
  useSellerSession({ ...state });
  useSellerReports({ ...state, seller });
  useProductDetail({ ...state });
  const visibleProducts = useAvailableProducts(products);
  const filtered = favoritesOnly
    ? visibleProducts.filter((p) => favorites.includes(p.id))
    : visibleProducts;
  const { add, changeCart, removeSelected, checkout } = useCartActions({
    ...state,
    seller,
    perform,
    enrich,
    refreshPrivate,
    selectedLots,
  });

  const { login, registerSeller, advanceSellerStep } = useAuthActions({
    ...state,
    perform,
  });

  const { saveModal } = useEditActions({ ...state, perform, refreshPrivate });
  const {
    viewOrder,
    changeOrder,
    confirmPickup,
    createShipment,
    retryMomoPayment,
    simulateMockPayment,
  } = useOrderActions({
    ...state,
    perform,
    refreshPrivate,
  });

  return {
    ...state,
    category,
    products: visibleProducts,
    seller,
    hasSellerStore,
    cartCount,
    cartTotal,
    cartGroups,
    selectedLots,
    favorite,
    perform,
    refreshPrivate,
    filtered,
    add,
    changeCart,
    removeSelected,
    login,
    registerSeller,
    advanceSellerStep,
    checkout,
    saveModal,
    viewOrder,
    changeOrder,
    confirmPickup,
    createShipment,
    retryMomoPayment,
    simulateMockPayment,
  };
}
