"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";

type Dependencies = {
  seller: boolean;
  sellerStoresLoaded: boolean;
  hasSellerStore: boolean;
  sellerTab: string;
  setSellerTab: Dispatch<SetStateAction<string>>;
  setLotExpiryFilter: Dispatch<SetStateAction<string>>;
};
export function useSellerTab({
  seller,
  sellerStoresLoaded,
  hasSellerStore,
  sellerTab,
  setSellerTab,
  setLotExpiryFilter,
}: Dependencies) {
  useEffect(() => {
    if (sellerTab === "expiry") { setLotExpiryFilter("near"); setSellerTab("lots"); }
    if (seller && sellerStoresLoaded && !hasSellerStore && sellerTab !== "stores")
      setSellerTab("stores");
  }, [seller, sellerStoresLoaded, hasSellerStore, sellerTab, setSellerTab, setLotExpiryFilter]);
}
