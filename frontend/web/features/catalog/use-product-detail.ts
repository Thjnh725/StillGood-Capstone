"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useEffectEvent } from "react";
import { loadProductDetail } from "./catalog-api";
import {
  type Product,
  type Raw,
} from "../../lib/api";

type Dependencies = {
  path: string;
  setDetail: Dispatch<SetStateAction<Product | null>>;
  setQuantity: Dispatch<SetStateAction<number>>;
  setSelectedLot: Dispatch<SetStateAction<number>>;
  setActiveImage: Dispatch<SetStateAction<number>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  categoryRows: Raw[];
  setError: Dispatch<SetStateAction<string>>;
};
export function useProductDetail({
  path,
  setDetail,
  setQuantity,
  setSelectedLot,
  setActiveImage,
  setLoading,
  categoryRows,
  setError,
}: Dependencies) {
  const loadDetail = useEffectEvent((id: number, signal: AbortSignal) =>
    loadProductDetail(id, categoryRows, signal),
  );
  useEffect(() => {
    if (!path.startsWith("/san-pham/")) {
      setDetail(null);
      return;
    }
    const id = Number(path.split("/")[2]);
    let alive = true;
    const controller = new AbortController();
    setDetail(null);
    setQuantity(1);
    setSelectedLot(0);
    setActiveImage(0);
    setLoading(true);
    loadDetail(id, controller.signal)
      .then((x) => {
        if (alive) {
          setDetail(x);
          setSelectedLot(x.lots[0]?.id || 0);
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [
    path,
    setDetail,
    setQuantity,
    setSelectedLot,
    setActiveImage,
    setLoading,
    setError,
  ]);
}
