"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { num, type Product, type Raw, str } from "../../lib/api";

type Dependencies = {
  categoryRows: Raw[];
  setProducts: Dispatch<SetStateAction<Product[]>>;
};
export function useCategoryLabels({ categoryRows, setProducts }: Dependencies) {
  useEffect(() => {
    if (!categoryRows.length) return;
    setProducts((current) =>
      current.map((item) => ({
        ...item,
        // Only override with the (possibly incomplete, buyer-facing) global category list when it
        // actually has a match — keep whatever the product's own API response already set
        // otherwise, since that already carries the real name even for store-scoped categories.
        category:
          str(
            categoryRows.find(
              (category) => num(category.maDanhMuc) === item.categoryId,
            )?.tenDanhMuc,
          ) ||
          item.category ||
          "Khác",
      })),
    );
  }, [categoryRows, setProducts]);
}
