"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { type Raw, raw, request } from "../../lib/api";

type Dependencies = {
  path: string;
  setOrderDetail: Dispatch<SetStateAction<Raw | null>>;
  setOrderDetailLoading: Dispatch<SetStateAction<boolean>>;
  setOrderDetailError: Dispatch<SetStateAction<string>>;
};
export function useOrderDetail({
  path,
  setOrderDetail,
  setOrderDetailLoading,
  setOrderDetailError,
}: Dependencies) {
  useEffect(() => {
    if (!path.startsWith("/don-hang/")) {
      setOrderDetail(null);
      setOrderDetailError("");
      return;
    }
    const id = Number(path.split("/")[2]);
    if (!id) return;
    let alive = true;
    setOrderDetail(null);
    setOrderDetailError("");
    setOrderDetailLoading(true);
    request(`/api/orders/${id}`)
      .then((v) => {
        if (alive) setOrderDetail(raw(v));
      })
      .catch((e) => {
        if (alive)
          setOrderDetailError(
            e instanceof Error ? e.message : "Không tải được đơn hàng.",
          );
      })
      .finally(() => {
        if (alive) setOrderDetailLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [path, setOrderDetail, setOrderDetailLoading, setOrderDetailError]);
}
