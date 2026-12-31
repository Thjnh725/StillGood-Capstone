"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { type Raw, list, request } from "../../lib/api";

type Dependencies = {
  modal: "password" | "address" | "product" | "store" | "lot" | null;
  categoryRows: Raw[];
  setCategoryRows: Dispatch<SetStateAction<Raw[]>>;
  setError: Dispatch<SetStateAction<string>>;
};
export function useCategoryOptions({
  modal,
  categoryRows,
  setCategoryRows,
  setError,
}: Dependencies) {
  useEffect(() => {
    if (modal !== "product" || categoryRows.length) return;
    let alive = true;
    request("/api/categories")
      .then((value) => {
        if (alive) setCategoryRows(list(value));
      })
      .catch((e) => {
        if (alive)
          setError(
            e instanceof Error
              ? e.message
              : "Không tải được danh mục sản phẩm.",
          );
      });
    return () => {
      alive = false;
    };
  }, [modal, categoryRows.length, setCategoryRows, setError]);
}
