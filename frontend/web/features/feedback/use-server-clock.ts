"use client";
import { useEffect, useState } from "react";

// Kept outside the hook so the clock is read where it is used, not while the component renders.
const deviceNow = () => Date.now();

// The time on the server, kept in step with the page. A countdown to a filing deadline is worked out from this, never from the
// buyer's own clock alone, so changing the device time neither opens nor closes a window. Re-renders every `tickMs`.
export function useServerClock(serverNow: unknown, tickMs = 30_000) {
  const [offset, setOffset] = useState(0);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (typeof serverNow !== "string") return;
    const iso = /(Z|[+-]\d{2}:?\d{2})$/.test(serverNow) ? serverNow : serverNow + "Z";
    const parsed = Date.parse(iso);
    const measured = Number.isFinite(parsed) ? parsed - deviceNow() : null;
    queueMicrotask(() => {
      if (measured != null) setOffset(measured);
    });
  }, [serverNow]);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return deviceNow() + offset;
}
