"use client";
import { useEffect, useState } from "react";
import {
  list,
  num,
  product,
  raw,
  request,
  store,
  type Product,
  type Store,
} from "../../lib/api";

export function useStorefront(
  id: number,
  search: string,
  category: string,
  page: number,
  retry: number,
  sort = "latest",
  minDiscount = "0",
  expiryLevel = "",
) {
  const [profile, setProfile] = useState<{
    id: number;
    shop?: Store;
    error?: string;
  }>();
  const [result, setResult] = useState<{
    key: string;
    products: Product[];
    total: number;
    error?: string;
  }>();
  const key = JSON.stringify([id, search, category, page, retry, sort, minDiscount, expiryLevel]);
  useEffect(() => {
    let active = true;
    request(`/api/stores/${id}`)
      .then((value) => {
        if (active) setProfile({ id, shop: store(raw(value)) });
      })
      .catch((e) => {
        if (active)
          setProfile({
            id,
            error: e instanceof Error ? e.message : "Không tải được cửa hàng.",
          });
      });
    return () => {
      active = false;
    };
  }, [id, retry]);
  const shop = profile?.id === id ? profile.shop : undefined;
  useEffect(() => {
    if (!shop) return;
    let active = true;
    const params = new URLSearchParams({
      search,
      page: String(page),
      pageSize: "20",
      storeId: String(id),
      sort,
      minDiscount,
    });
    if (category !== "all") params.set("categoryId", category);
    if (expiryLevel) params.set("expiryLevel", expiryLevel);
    const categories = (shop.categories ?? []).map((c) => ({
      maDanhMuc: c.id,
      tenDanhMuc: c.name,
    }));
    request(`/api/products?${params}`)
      .then((value) => {
        const rows = list(value).map((p) => product(p, categories));
        if (active)
          setResult({ key, products: rows, total: num(raw(value).total) });
      })
      .catch((e) => {
        if (active)
          setResult({
            key,
            products: [],
            total: 0,
            error: e instanceof Error ? e.message : "Không tải được sản phẩm.",
          });
      });
    return () => {
      active = false;
    };
  }, [shop, id, search, category, page, key, sort, minDiscount, expiryLevel]);
  return {
    shop,
    profileError: profile?.id === id ? profile.error : undefined,
    products: result?.key === key ? result.products : [],
    total: result?.key === key ? result.total : 0,
    loadingProducts: result?.key !== key,
    productError: result?.key === key ? result.error : undefined,
  };
}
