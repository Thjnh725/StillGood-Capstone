"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import {
  type CartLine,
  type Raw,
  type Session,
  setSession,
  restoreSession,
  restoreSessionAsync,
} from "../../lib/api";

type Dependencies = {
  updateSession: Dispatch<SetStateAction<Session | null>>;
  setCartRows: Dispatch<SetStateAction<CartLine[]>>;
  setOrders: Dispatch<SetStateAction<Raw[]>>;
  setAddresses: Dispatch<SetStateAction<Raw[]>>;
  setProfile: Dispatch<SetStateAction<Raw>>;
  setError: Dispatch<SetStateAction<string>>;
  setFavorites: Dispatch<SetStateAction<number[]>>;
};
export function useSessionLifecycle({
  updateSession,
  setCartRows,
  setOrders,
  setAddresses,
  setProfile,
  setError,
  setFavorites,
}: Dependencies) {
  useEffect(() => {
    const expire = () => {
      updateSession(null);
      setSession(null);
      setCartRows([]);
      setOrders([]);
      setAddresses([]);
      setProfile({});
      setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    };
    window.addEventListener("stillgood:expired", expire);
    let mounted = true;
    const sync = () => { if (mounted) updateSession(restoreSession()); };
    window.addEventListener("stillgood:session-updated", sync);
    const restored = restoreSession();
    if (restored) updateSession(restored);
    else void restoreSessionAsync().then(value => { if (mounted && value) updateSession(value); });
    try {
      const saved = JSON.parse(
        localStorage.getItem("stillgood:favorites") || "[]",
      );
      if (Array.isArray(saved))
        setFavorites(saved.filter((x) => typeof x === "number"));
    } catch {}
    return () => {
      mounted = false;
      window.removeEventListener("stillgood:expired", expire);
      window.removeEventListener("stillgood:session-updated", sync);
    };
  }, [
    setAddresses,
    setCartRows,
    setError,
    setFavorites,
    setOrders,
    setProfile,
    updateSession,
  ]);
}
