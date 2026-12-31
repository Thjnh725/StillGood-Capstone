"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { catalogCache } from "./catalog-cache";

type Dependencies = {
  setPage: Dispatch<SetStateAction<number>>;
  setCatalogReady: Dispatch<SetStateAction<boolean>>;
};
export function useCatalogRestore({ setPage, setCatalogReady }: Dependencies) {
  useEffect(() => {
    setPage(catalogCache.lastPage());
    setCatalogReady(true);
  }, [setCatalogReady, setPage]);
}
