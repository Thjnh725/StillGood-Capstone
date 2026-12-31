"use client";
import { useEffect, useEffectEvent } from "react";
import { request, type Session } from "../../lib/api";

/** Redirect query parameters are untrusted: only the server may confirm payment. */
export function usePayosReturn(session: Session | null, refresh: () => Promise<void>, setError: (message: string) => void) {
  const sync = useEffectEvent(async (group: string) => {
    try {
      await request(`/api/payments/payos/groups/${encodeURIComponent(group)}`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Chưa xác nhận được thanh toán payOS."); }
  });
  useEffect(() => {
    if (session?.role !== "Buyer") return;
    const url = new URL(window.location.href);
    const group = url.searchParams.get("payosGroup");
    if (!group || !/^[0-9a-f-]{36}$/i.test(group)) return;
    url.searchParams.delete("payosGroup");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    void sync(group);
  }, [session]);
}
