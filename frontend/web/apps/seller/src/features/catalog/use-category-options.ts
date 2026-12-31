"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { type Raw, list, request } from "../../lib/api";

type Dependencies = {
  categoryRows: Raw[];
  setCategoryRows: Dispatch<SetStateAction<Raw[]>>;
  setError: Dispatch<SetStateAction<string>>;
};
// Fetched once per session (not gated to opening the product modal), since
// the products tab's category filter chips need the same list.
export function useCategoryOptions({
  categoryRows,
  setCategoryRows,
  setError,
}: Dependencies) {
  useEffect(() => {
    if (categoryRows.length) return;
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
  }, [categoryRows.length, setCategoryRows, setError]);
}
