import { useEffect, useEffectEvent, useState } from "react";
import { list, request, type Raw, type Session } from "./api";
import { useVisibleRefresh } from "./use-visible-refresh";

export function useComplaintCount(session: Session | null, needsAction: (row: Raw) => boolean, context: string) {
  const [count, setCount] = useState(0);
  const key = session ? `${session.accessToken}:${context}` : "";
  async function load(signal: AbortSignal) {
    if (!session) return;
    const data = await request("/api/complaints", { signal, headers: { Authorization: `Bearer ${session.accessToken}` } });
    if (!signal.aborted) setCount(list(data).filter(needsAction).length);
  }
  const sync = useEffectEvent(load);
  useEffect(() => {
    setCount(0);
    if (!key) return;
    const controller = new AbortController();
    void sync(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [key]);
  useVisibleRefresh(key, load);
  return count;
}
