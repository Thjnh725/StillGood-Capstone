"use client";
import { useState } from "react";
import type { CartLine } from "../../lib/api";
export function useCartState() {
  const [delivery, setDelivery] = useState("DELIVERY");
  const [cartRows, setCartRows] = useState<CartLine[]>([]);
  const [cartState, setCartState] = useState({ token: "", loading: false, error: "" });
  // Cart items are selected for checkout by default; this tracks the ones a
  // buyer explicitly unchecked, so newly added items need no extra syncing.
  const [deselectedLots, setDeselectedLots] = useState<number[]>([]);
  return {
    delivery,
    setDelivery,
    cartRows,
    setCartRows,
    cartState,
    setCartState,
    deselectedLots,
    setDeselectedLots,
  };
}
