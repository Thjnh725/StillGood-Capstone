"use client";
import { useRef, useState } from "react";
import type { Raw } from "../../lib/api";
import { useAccountState } from "../account/use-account-state";
import { useAuthState } from "../auth/use-auth-state";
import { useOrdersState } from "../orders/use-orders-state";
import {
  parseSellerSearch,
  type SellerRouteState,
} from "../seller/seller-history";
import { useSellerState } from "../seller/use-seller-state";
import { useSharedState } from "./use-shared-state";

export function useMarketplaceState() {
  const initialRouteRef = useRef<SellerRouteState | null>(null);
  if (initialRouteRef.current === null) {
    initialRouteRef.current = parseSellerSearch(
      typeof window !== "undefined" ? window.location.search : "",
    );
  }
  const initialRoute = initialRouteRef.current;

  const auth = useAuthState();
  const orders = useOrdersState(initialRoute.orderId);
  const seller = useSellerState(initialRoute);
  const account = useAccountState();
  const shared = useSharedState(initialRoute.modal);
  // Only the product-category picker (used by the "create product" modal)
  // needed from the buyer app's catalog state.
  const [categoryRows, setCategoryRows] = useState<Raw[]>([]);
  // Set by the overview "category performance" drawer's "Xem chi tiết danh mục"
  // action, consumed once by the products tab to pre-apply a category chip.
  const [productCategoryFilter, setProductCategoryFilter] = useState<number | null>(null);
  return {
    ...auth,
    ...orders,
    ...seller,
    ...account,
    ...shared,
    categoryRows,
    setCategoryRows,
    productCategoryFilter,
    setProductCategoryFilter,
  };
}
