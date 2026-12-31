"use client";
import { useEffect, useEffectEvent } from "react";

/** Refresh quietly while visible; serialize requests and discard work after cleanup. */
export function useVisibleRefresh(
  key: string,
  refresh: (signal: AbortSignal) => Promise<void>,
) {
  const run = useEffectEvent(refresh);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let running = false;
    const sync = async () => {
      if (controller.signal.aborted || running || document.hidden || !navigator.onLine) return;
      running = true;
      try { await run(controller.signal); } catch { /* Keep the last confirmed data; retry next tick. */ }
      finally { running = false; }
    };
    const timer = window.setInterval(() => { void sync(); }, 5000);
    const onResume = () => { void sync(); };
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [key]);
}
