"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useMemo, useRef } from "react";
import {
  num,
  str,
  type Product,
  type Raw,
  type Store,
} from "../../lib/api";
import { resolveCatalogCategory } from "../../lib/catalog-categories";
import { type Catalog } from "../../lib/catalog-cache";
import { availableProducts } from "../../lib/product-availability";
import { catalogCache } from "./catalog-cache";
import { type CatalogFilters, loadCatalogPage } from "./load-catalog-page";

const FILTER_CACHE_FRESH_MS = 10_000;
const FILTER_CACHE_MAX = 30;
const SEARCH_DEBOUNCE_MS = 220;

type Dependencies = {
  catalogReady: boolean;
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  query: string;
  category: string;
  categoryRows: Raw[];
  sort: string;
  onlyDeals: boolean;
  minDiscount: number;
  minDays: string;
  maxDays: string;
  expiryLevel: string;
  favorites: number[];
  favoritesOnly: boolean;
  setCategoryRows: Dispatch<SetStateAction<Raw[]>>;
  setStores: Dispatch<SetStateAction<Store[]>>;
  setProducts: Dispatch<SetStateAction<Product[]>>;
  setTotal: Dispatch<SetStateAction<number>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setCatalogError: Dispatch<SetStateAction<string>>;
  path: string;
};

export function useCatalog({
  catalogReady,
  page,
  setPage,
  query,
  category,
  categoryRows,
  sort,
  onlyDeals,
  minDiscount,
  minDays,
  maxDays,
  expiryLevel,
  favorites,
  favoritesOnly,
  setCategoryRows,
  setStores,
  setProducts,
  setTotal,
  setLoading,
  setCatalogError,
  path,
}: Dependencies) {
  const filteredCacheRef = useRef<Map<string, { savedAt: number; data: Catalog }>>(
    new Map(),
  );
  const lastSearchRef = useRef(query.trim());

  const search = query.trim();
  const normalizedCategory = resolveCatalogCategory(category);
  const matchedCategoryId =
    normalizedCategory === "Tất cả"
      ? undefined
      : num(
          categoryRows.find((c) => str(c.tenDanhMuc) === normalizedCategory)
            ?.maDanhMuc,
        ) || undefined;
  const unmatchedCategory =
    normalizedCategory !== "Tất cả" &&
    categoryRows.length > 0 &&
    matchedCategoryId === undefined;

  const sortedFavoriteIds = useMemo(
    () =>
      favoritesOnly
        ? Array.from(new Set(favorites.filter((id) => Number.isInteger(id) && id > 0))).sort(
            (a, b) => a - b,
          )
        : undefined,
    [favorites, favoritesOnly],
  );

  const isDefaultUnfiltered =
    !search &&
    !matchedCategoryId &&
    !unmatchedCategory &&
    !minDays && !maxDays && !expiryLevel &&
    !onlyDeals &&
    !favoritesOnly &&
    sort === "featured";

  const queryKey = useMemo(
    () =>
      JSON.stringify({
        page,
        search,
        categoryId: matchedCategoryId ?? 0,
        sort,
        onlyDeals,
        minDiscount,
        minDays,
        maxDays,
        expiryLevel,
        ids: sortedFavoriteIds ?? null,
      }),
    [page, search, matchedCategoryId, sort, onlyDeals, minDiscount, minDays, maxDays, expiryLevel, sortedFavoriteIds],
  );

  useEffect(() => {
    if (!catalogReady) return;

    const searchJustChangedToNonEmpty =
      search !== lastSearchRef.current && search.length > 0;
    lastSearchRef.current = search;

    if (unmatchedCategory || (favoritesOnly && (sortedFavoriteIds?.length ?? 0) === 0)) {
      setProducts([]);
      setTotal(0);
      setCatalogError("");
      setLoading(false);
      return;
    }

    let alive = true;
    const controller = new AbortController();

    function show(data: Catalog) {
      setCategoryRows(data.categories);
      setStores(data.stores);
      setProducts(availableProducts(data.products, Date.now()));
      setTotal(data.total);
    }

    const filters: CatalogFilters | undefined = isDefaultUnfiltered
      ? undefined
      : {
          search: search || undefined,
          categoryId: matchedCategoryId,
          sort,
          minDiscount: minDiscount || undefined,
          ids: sortedFavoriteIds,
          minDays: minDays === "" ? undefined : Number(minDays),
          maxDays: maxDays === "" ? undefined : Number(maxDays),
          expiryLevel: expiryLevel || undefined,
        };

    const cachedEntry = isDefaultUnfiltered
      ? catalogCache.read(page)
      : filteredCacheRef.current.get(queryKey);
    let hasData = !!cachedEntry;

    if (isDefaultUnfiltered) {
      catalogCache.rememberPage(page);
    }

    if (cachedEntry) {
      show(cachedEntry.data);
      setCatalogError("");
      setLoading(false);
    } else {
      setProducts([]);
      setTotal(0);
      setCatalogError("");
      setLoading(true);
    }

    async function load() {
      if (
        !isDefaultUnfiltered &&
        cachedEntry &&
        Date.now() - cachedEntry.savedAt < FILTER_CACHE_FRESH_MS
      ) {
        return;
      }
      try {
        const data = isDefaultUnfiltered
          ? await catalogCache.load(page, () =>
              loadCatalogPage(page, undefined, controller.signal),
            )
          : await loadCatalogPage(page, filters, controller.signal);

        if (!alive) return;

        if (!isDefaultUnfiltered) {
          const cache = filteredCacheRef.current;
          cache.delete(queryKey);
          cache.set(queryKey, { savedAt: Date.now(), data });
          if (cache.size > FILTER_CACHE_MAX) {
            const oldestKey = cache.keys().next().value;
            if (oldestKey !== undefined) cache.delete(oldestKey);
          }
        }

        if (page > 1 && data.products.length === 0 && data.total > 0) {
          setPage(Math.max(1, Math.ceil(data.total / 20)));
          return;
        }

        show(data);
        hasData = true;
        setCatalogError("");
      } catch (e) {
        if (!alive) return;
        if (
          e instanceof Error &&
          (e.name === "AbortError" || e.message === "Yêu cầu đã bị hủy.")
        ) {
          return;
        }
        const message =
          e instanceof Error ? e.message : "Không tải được sản phẩm.";
        setCatalogError(
          hasData
            ? `${message} Đang hiển thị danh sách đã lưu; giá và tồn kho sẽ được kiểm tra khi mua.`
            : message,
        );
      } finally {
        if (alive) setLoading(false);
      }
    }

    const debounceMs =
      searchJustChangedToNonEmpty &&
      !cachedEntry &&
      (path === "/" || path === "/tim-kiem")
        ? SEARCH_DEBOUNCE_MS
        : 0;

    const debounceTimer = window.setTimeout(() => {
      if (alive) void load();
    }, debounceMs);

    const refresh = () => {
      if (
        ["/", "/tim-kiem", "/cua-hang"].includes(path) &&
        document.visibilityState === "visible"
      ) {
        filteredCacheRef.current.delete(queryKey);
        void load();
      }
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);

    return () => {
      alive = false;
      window.clearTimeout(debounceTimer);
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [
    catalogReady,
    page,
    setPage,
    search,
    matchedCategoryId,
    unmatchedCategory,
    sort,
    onlyDeals,
    minDiscount,
    minDays,
    maxDays,
    expiryLevel,
    favoritesOnly,
    sortedFavoriteIds,
    isDefaultUnfiltered,
    queryKey,
    path,
    setLoading,
    setCategoryRows,
    setStores,
    setProducts,
    setTotal,
    setCatalogError,
  ]);
}
