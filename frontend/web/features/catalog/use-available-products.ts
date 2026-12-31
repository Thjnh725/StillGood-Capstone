"use client";
import { useEffect, useState } from "react";
import type { Product } from "../../lib/api";
import {
  availableProducts,
  nextProductExpiry,
} from "../../lib/product-availability";

/** Expire on the next lot boundary, including when a suspended tab becomes visible. */
export function useAvailableProducts(products: Product[]) {
  const [now, setNow] = useState(() => Date.now());
  const nextExpiry = nextProductExpiry(products, now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer =
      nextExpiry === null
        ? undefined
        : window.setTimeout(
            update,
            Math.min(2_147_483_647, Math.max(0, nextExpiry - Date.now() + 1)),
          );
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [nextExpiry, now]);
  return availableProducts(products, now);
}
