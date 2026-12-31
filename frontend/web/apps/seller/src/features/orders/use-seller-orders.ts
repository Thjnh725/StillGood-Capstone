import { useEffect, useEffectEvent, useState } from "react";
import { list, num, raw, request, type Raw, type Session } from "../../lib/api";
import { useVisibleRefresh } from "../../../../../packages/shared/use-visible-refresh";

export function useSellerOrders(session: Session | null, storeId: number, status: string, receive: string, search: string, page: number, pageSize: number, revision: Raw[]) {
  const [result, setResult] = useState<{ key: string; data?: Raw; error?: string }>();
  const params = new URLSearchParams({ storeId: String(storeId), status, receive, search, page: String(page), pageSize: String(pageSize) });
  const url = `/api/seller/orders?${params}`;
  const key = session?.role === "Seller" && storeId ? `${session.accessToken}:${url}` : "";
  async function load(signal: AbortSignal) {
    const value = await request(url, { signal, headers: { Authorization: `Bearer ${session?.accessToken}` } });
    if (!signal.aborted) setResult({ key, data: raw(value) });
  }
  const sync = useEffectEvent(load);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void sync(controller.signal).catch(error => {
        if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : "Không tải được đơn hàng." });
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, revision]);
  useVisibleRefresh(key, load);
  const data = result?.key === key ? result.data : undefined;
  return { orders: list(data?.items), counts: raw(data?.counts), total: num(data?.total), page: num(data?.page) || page,
    loading: !!key && result?.key !== key, error: result?.key === key ? result.error : undefined };
}
