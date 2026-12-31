"use client";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import type { Raw, Store } from "../../lib/api";
import type { SellerRouteState } from "./seller-history";

export function useSellerState(initialRoute?: Partial<SellerRouteState>) {
  const [sellerStores, setSellerStores] = useState<Store[]>([]);
  const [sellerStoresToken, setSellerStoresToken] = useState("");
  const [sellerTab, setSellerTab] = useState<string>(
    initialRoute?.tab || "overview",
  );
  const [sellerProducts, setSellerProducts] = useState<Raw[]>([]);
  const [sellerProductPage, setSellerProductPage] = useState(1);
  const [sellerProductTotal, setSellerProductTotal] = useState(0);
  const [lots, setLots] = useState<Raw[]>([]);
  const [lotsLoading, setLotsLoading] = useState(false);
  const [lotsError, setLotsError] = useState("");
  const [lotFocusId, setLotFocusId] = useState(initialRoute?.lotId ?? 0);
  const [lotExpiryFilter, setLotExpiryFilter] = useState(initialRoute?.lotExpiry ?? "all");
  const [lotProductFilter, setRawLotProductFilter] = useState<Raw | null>(null);
  const [pendingLotProductId, setPendingLotProductId] = useState(
    initialRoute?.lotProductId ?? 0,
  );
  const [alerts, setAlerts] = useState<Raw[]>([]);
  const [complaints, setComplaints] = useState<Raw[]>([]);
  const [dashboard, setDashboard] = useState<Raw>({});
  const [revenue, setRevenue] = useState<Raw[]>([]);
  const [sellerStore, setSellerStore] = useState(0);
  const [range, setRange] = useState(() => ({
    from: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
    to: new Date().toISOString().slice(0, 10),
  }));
  const [sellerRegistrationNeeded, setSellerRegistrationNeeded] =
    useState(false);
  const [sellerStep, setSellerStep] = useState(0);
  const [sellerReviewStatus, setSellerReviewStatus] = useState("");
  const [sellerReviewReason, setSellerReviewReason] = useState("");
  const [sellerAccessError, setSellerAccessError] = useState("");
  const [sellerAccessRetry, setSellerAccessRetry] = useState(0);
  const [newLotProductId, setNewLotProductId] = useState(
    initialRoute?.newLotProductId ?? 0,
  );
  const [editingStoreId, setEditingStoreId] = useState(0);
  const [editingProductId, setEditingProductId] = useState(
    initialRoute?.editingProductId ?? 0,
  );

  const setLotProductFilter: Dispatch<SetStateAction<Raw | null>> = useCallback(
    (value) => {
      setPendingLotProductId(0);
      setRawLotProductFilter(value);
    },
    [],
  );

  return {
    sellerStores,
    sellerStoresToken,
    setSellerStoresToken,
    setSellerStores,
    sellerTab,
    setSellerTab,
    sellerProducts,
    setSellerProducts,
    sellerProductPage,
    setSellerProductPage,
    sellerProductTotal,
    setSellerProductTotal,
    lots,
    lotsLoading, setLotsLoading, lotsError, setLotsError,
    lotFocusId, setLotFocusId, lotExpiryFilter, setLotExpiryFilter,
    lotProductFilter,
    setLotProductFilter,
    applyLotProductFilter: setRawLotProductFilter,
    pendingLotProductId,
    setPendingLotProductId,
    setLots,
    alerts,
    setAlerts,
    complaints,
    setComplaints,
    dashboard,
    setDashboard,
    revenue,
    setRevenue,
    sellerStore,
    setSellerStore,
    range,
    setRange,
    sellerRegistrationNeeded,
    setSellerRegistrationNeeded,
    sellerReviewStatus,
    setSellerReviewStatus,
    sellerReviewReason,
    setSellerReviewReason,
    sellerStep,
    sellerAccessError,
    setSellerAccessError,
    sellerAccessRetry,
    setSellerAccessRetry,
    setSellerStep,
    newLotProductId,
    setNewLotProductId,
    editingStoreId,
    setEditingStoreId,
    editingProductId,
    setEditingProductId,
  };
}
