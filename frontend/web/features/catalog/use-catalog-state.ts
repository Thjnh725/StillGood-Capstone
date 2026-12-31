"use client";
import type { SetStateAction } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Product, Raw, Store } from "../../lib/api";
import { catalogDefaults } from "./catalog-mode";

export function useCatalogState(path = "/") {
  const [query, setQueryState] = useState("");
  const [category, setCategoryState] = useState("Tất cả");
  const defaults = catalogDefaults(path);
  const [sort, setSortState] = useState(defaults.sort);
  const [minDiscount, setMinDiscountState] = useState(defaults.onlyDeals ? 40 : 0);
  const onlyDeals = minDiscount > 0;
  const [catalogPath, setCatalogPath] = useState(path);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [favoritesOnly, setFavoritesOnlyState] = useState(false);
  const [page, setPage] = useState(1);
  const [minDays, setMinDaysState] = useState("");
  const [maxDays, setMaxDaysState] = useState("");
  const [expiryLevel, setExpiryLevelState] = useState("");
  // Reset before children load the next catalog; avoid fetching with the previous page's filters.
  if (catalogPath !== path) {
    setCatalogPath(path);
    if (path === "/" || path === "/tim-kiem") {
      const next = catalogDefaults(path, path === "/" ? "" : query);
      setSortState(next.sort);
      setMinDiscountState(next.onlyDeals ? 40 : 0);
      setCategoryState("Tất cả");
      setFavoritesOnlyState(false);
      setMinDaysState("");
      setMaxDaysState("");
      setExpiryLevelState("");
      setPage(1);
      if (path === "/") setQueryState("");
    }
  }
  const setMinDays = useCallback((value: string) => { setMinDaysState(value); setPage(1); }, []);
  const setMaxDays = useCallback((value: string) => { setMaxDaysState(value); setPage(1); }, []);
  const setExpiryLevel = useCallback((value: string) => { setExpiryLevelState(value); setPage(1); }, []);

  const [total, setTotal] = useState(0);
  const [detail, setDetail] = useState<Product | null>(null);
  const [selectedLot, setSelectedLot] = useState<number>(0);
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [catalogReady, setCatalogReady] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [categoryRows, setCategoryRows] = useState<Raw[]>([]);

  const queryRef = useRef(query);
  const categoryRef = useRef(category);
  const sortRef = useRef(sort);
  const onlyDealsRef = useRef(onlyDeals);
  const favoritesOnlyRef = useRef(favoritesOnly);

  useEffect(() => {
    queryRef.current = query;
    categoryRef.current = category;
    sortRef.current = sort;
    onlyDealsRef.current = onlyDeals;
    favoritesOnlyRef.current = favoritesOnly;
  }, [query, category, sort, onlyDeals, favoritesOnly]);

  const setQuery = useCallback((next: SetStateAction<string>) => {
    const value = typeof next === "function" ? next(queryRef.current) : next;
    if (value !== queryRef.current) {
      queryRef.current = value;
      setQueryState(value);
      setPage(1);
    }
  }, []);

  const setCategory = useCallback((next: SetStateAction<string>) => {
    const value = typeof next === "function" ? next(categoryRef.current) : next;
    if (value !== categoryRef.current) {
      categoryRef.current = value;
      setCategoryState(value);
      setPage(1);
    }
  }, []);

  const setSort = useCallback((next: SetStateAction<string>) => {
    const value = typeof next === "function" ? next(sortRef.current) : next;
    if (value !== sortRef.current) {
      sortRef.current = value;
      setSortState(value);
      setPage(1);
    }
  }, []);

  const setOnlyDeals = useCallback((next: SetStateAction<boolean>) => {
    const value = typeof next === "function" ? next(onlyDealsRef.current) : next;
    onlyDealsRef.current = value;
    setMinDiscountState(value ? 40 : 0);
    setPage(1);
  }, []);

  const setMinDiscount = useCallback((value: number) => {
    setMinDiscountState(value);
    onlyDealsRef.current = value > 0;
    setPage(1);
  }, []);

  const setFavoritesOnly = useCallback((next: SetStateAction<boolean>) => {
    const value = typeof next === "function" ? next(favoritesOnlyRef.current) : next;
    if (value !== favoritesOnlyRef.current) {
      favoritesOnlyRef.current = value;
      setFavoritesOnlyState(value);
      setPage(1);
    }
  }, []);

  return {
    minDiscount, setMinDiscount,
    minDays, setMinDays, maxDays, setMaxDays, expiryLevel, setExpiryLevel,
    query,
    setQuery,
    category,
    setCategory,
    sort,
    setSort,
    onlyDeals,
    setOnlyDeals,
    favorites,
    setFavorites,
    favoritesOnly,
    setFavoritesOnly,
    page,
    setPage,
    total,
    setTotal,
    detail,
    setDetail,
    selectedLot,
    setSelectedLot,
    quantity,
    setQuantity,
    activeImage,
    setActiveImage,
    catalogReady,
    setCatalogReady,
    catalogError,
    setCatalogError,
    products,
    setProducts,
    stores,
    setStores,
    categoryRows,
    setCategoryRows,
  };
}
