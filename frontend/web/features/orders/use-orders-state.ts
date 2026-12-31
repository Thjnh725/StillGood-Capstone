"use client";
import { useState } from "react";
import type { Raw } from "../../lib/api";
export function useOrdersState() {
  const [orderDetail, setOrderDetail] = useState<Raw | null>(null);
  const [orderDetailLoading, setOrderDetailLoading] = useState(false);
  const [orderDetailError, setOrderDetailError] = useState("");
  const [pendingCancel, setPendingCancel] = useState<number | null>(null);
  const [orders, setOrders] = useState<Raw[]>([]);
  const [ordersState, setOrdersState] = useState<{ token: string; loading: boolean; error: string }>({ token: "", loading: false, error: "" });
  return {
    orderDetail,
    setOrderDetail,
    orderDetailLoading,
    setOrderDetailLoading,
    orderDetailError,
    setOrderDetailError,
    pendingCancel,
    setPendingCancel,
    orders,
    ordersState,
    setOrdersState,
    setOrders,
  };
}
