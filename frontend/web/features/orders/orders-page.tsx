"use client";
import { AuthGate } from "../auth/auth-gate";
import { useMarketplace } from "../shared/marketplace-provider";
import { BuyerOrdersView } from "./buyer-orders-view";

export function OrdersPage() {
  const { session } = useMarketplace();
  return <>{session ? <BuyerOrdersView /> : <AuthGate />}</>;
}
