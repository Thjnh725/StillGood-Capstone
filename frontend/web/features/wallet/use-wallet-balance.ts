"use client";
import { useCallback, useEffect, useState } from "react";
import { num, raw, request } from "../../lib/api";

/** The buyer's StillGood wallet balance (null until it is known, or when it could not be read). */
export function useWalletBalance(enabled: boolean) {
  const [balance, setBalance] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    request("/api/buyer-wallet")
      .then((value) => {
        if (alive) setBalance(num(raw(value).soDu));
      })
      .catch(() => {
        if (alive) setBalance(null);
      });
    return () => {
      alive = false;
    };
  }, [enabled, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { balance: enabled ? balance : null, reload };
}
