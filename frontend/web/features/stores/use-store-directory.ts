"use client";
import { useEffect, useState } from "react";
import { list, request, store, type Store } from "../../lib/api";

/** Directory data does not wait for the home page's product-detail requests. */
export function useStoreDirectory(cached: Store[]) {
  const [result, setResult] = useState<{ stores?: Store[]; error?: string }>();
  useEffect(() => {
    let active = true,
      pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const stores = list(await request("/api/stores")).map(store);
        if (active) setResult({ stores });
      } catch (e) {
        if (active)
          setResult((previous) => ({
            ...previous,
            error: e instanceof Error ? e.message : "Không tải được cửa hàng.",
          }));
      } finally {
        pending = false;
      }
    }
    const visibleRefresh = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    const timer = window.setInterval(visibleRefresh, 60000);
    window.addEventListener("focus", visibleRefresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", visibleRefresh);
    };
  }, []);
  return {
    stores: result?.stores ?? cached,
    loading: !result && !cached.length,
    error: result?.error,
  };
}
