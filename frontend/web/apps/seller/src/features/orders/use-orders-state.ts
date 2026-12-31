"use client";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import type { Raw } from "../../lib/api";

export function useOrdersState(initialOrderId = 0) {
  const [orderDetail, setRawOrderDetail] = useState<Raw | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState(initialOrderId);
  const [pendingCancel, setPendingCancel] = useState<number | null>(null);
  const [orders, setOrders] = useState<Raw[]>([]);
  const [ordersState, setOrdersState] = useState<{
    token: string;
    loading: boolean;
    error: string;
  }>({ token: "", loading: false, error: "" });

  const setOrderDetail: Dispatch<SetStateAction<Raw | null>> = useCallback(
    (value) => {
      setPendingOrderId(0);
      setRawOrderDetail(value);
    },
    [],
  );

  return {
    orderDetail,
    setOrderDetail,
    applyOrderDetail: setRawOrderDetail,
    pendingOrderId,
    setPendingOrderId,
    pendingCancel,
    setPendingCancel,
    orders,
    ordersState,
    setOrdersState,
    setOrders,
  };
}
