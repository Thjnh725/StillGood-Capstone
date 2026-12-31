"use client";
import { useState } from "react";
import type { Raw, Store } from "../../lib/api";
export function useSellerState() {
  const [sellerStores, setSellerStores] = useState<Store[]>([]);
  const [sellerStoresToken, setSellerStoresToken] = useState("");
  const [sellerTab, setSellerTab] = useState("overview");
  const [sellerProducts, setSellerProducts] = useState<Raw[]>([]);
  const [sellerProductPage, setSellerProductPage] = useState(1);
  const [sellerProductTotal, setSellerProductTotal] = useState(0);
  const [lots, setLots] = useState<Raw[]>([]);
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
  const [sellerAccessError, setSellerAccessError] = useState("");
  const [sellerAccessRetry, setSellerAccessRetry] = useState(0);
  const [newLotProductId, setNewLotProductId] = useState(0);
  const [editingStoreId, setEditingStoreId] = useState(0);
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
  };
}
