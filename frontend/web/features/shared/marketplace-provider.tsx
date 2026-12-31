"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useMarketplaceController } from "./use-marketplace-controller";

const MarketplaceContext = createContext<ReturnType<
  typeof useMarketplaceController
> | null>(null);
export function MarketplaceProvider({ children }: { children: ReactNode }) {
  const value = useMarketplaceController();
  return (
    <MarketplaceContext.Provider value={value}>
      {children}
    </MarketplaceContext.Provider>
  );
}
export function useMarketplace() {
  const value = useContext(MarketplaceContext);
  if (!value) throw new Error("MarketplaceProvider is required");
  return value;
}
