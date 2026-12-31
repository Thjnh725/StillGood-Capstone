"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";

type Dependencies = {
  seller: boolean;
  hasSellerStore: boolean;
  sellerTab: string;
  setSellerTab: Dispatch<SetStateAction<string>>;
};
export function useSellerTab({
  seller,
  hasSellerStore,
  sellerTab,
  setSellerTab,
}: Dependencies) {
  useEffect(() => {
    if (seller && !hasSellerStore && sellerTab !== "stores")
      setSellerTab("stores");
  }, [seller, hasSellerStore, sellerTab, setSellerTab]);
}
