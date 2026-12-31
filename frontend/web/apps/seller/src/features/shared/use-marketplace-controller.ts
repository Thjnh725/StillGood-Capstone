"use client";
import { FieldError } from "../../lib/api";
import { usePrivateData } from "../account/use-private-data";
import { usePrivateRefresh } from "../account/use-private-refresh";
import { useAuthActions } from "../auth/use-auth-actions";
import { useSessionLifecycle } from "../auth/use-session-lifecycle";
import { useCategoryOptions } from "../catalog/use-category-options";
import { useOrderActions } from "../orders/use-order-actions";
import { useSellerHistory } from "../seller/use-seller-history";
import { useSellerReports } from "../seller/use-seller-reports";
import { useSellerSession } from "../seller/use-seller-session";
import { useSellerTab } from "../seller/use-seller-tab";
import { useEditActions } from "./use-edit-actions";
import { useMarketplaceState } from "./use-marketplace-state";
import { useNoticeTimeout } from "./use-notice-timeout";

export function useMarketplaceController() {
  const state = useMarketplaceState();
  const {
    session,
    sellerStores,
    setSellerStores,
    busy,
    setBusy,
    setError,
    setFieldErrors,
  } = state;

  const seller = session?.role === "Seller";
  const sellerStoresLoaded =
    !!session?.accessToken && state.sellerStoresToken === session.accessToken;
  const hasSellerStore = sellerStoresLoaded && sellerStores.length > 0;

  useSessionLifecycle({ ...state });
  useNoticeTimeout({ ...state });
  useSellerTab({ ...state, seller, sellerStoresLoaded, hasSellerStore });
  const { goBack, markReplaceHistory } = useSellerHistory({
    ...state,
    seller,
  });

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

  useCategoryOptions({ ...state });
  const { refreshPrivate } = usePrivateData({
    ...state,
    seller,
    setStores: setSellerStores,
  });
  usePrivateRefresh({ ...state, perform, refreshPrivate });
  useSellerSession({ ...state });
  useSellerReports({ ...state, seller });

  const { login, registerSeller, advanceSellerStep } = useAuthActions({
    ...state,
    perform,
  });

  const { saveModal } = useEditActions({
    ...state,
    perform,
    refreshPrivate,
    markReplaceHistory,
  });
  const {
    viewOrder,
    changeOrder,
    confirmPickup,
    createShipment,
    retryMomoPayment,
  } = useOrderActions({
    ...state,
    perform,
    refreshPrivate,
  });

  return {
    ...state,
    seller,
    sellerStoresLoaded,
    hasSellerStore,
    goBack,
    markReplaceHistory,
    perform,
    refreshPrivate,
    login,
    registerSeller,
    advanceSellerStep,
    saveModal,
    viewOrder,
    changeOrder,
    confirmPickup,
    createShipment,
    retryMomoPayment,
  };
}
