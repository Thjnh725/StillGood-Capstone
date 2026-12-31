"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import {
  type Raw,
  type Session,
  setSession,
  restoreSession,
  restoreSessionAsync,
} from "../../lib/api";

// Seller-app fork of the buyer app's useSessionLifecycle: drops cart/favorites,
// which this app never has state for.
type Dependencies = {
  updateSession: Dispatch<SetStateAction<Session | null>>;
  setOrders: Dispatch<SetStateAction<Raw[]>>;
  setProfile: Dispatch<SetStateAction<Raw>>;
  setError: Dispatch<SetStateAction<string>>;
};
export function useSessionLifecycle({
  updateSession,
  setOrders,
  setProfile,
  setError,
}: Dependencies) {
  useEffect(() => {
    const expire = () => {
      updateSession(null);
      setSession(null);
      setOrders([]);
      setProfile({});
      setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    };
    window.addEventListener("stillgood:expired", expire);
    let mounted = true;
    const applySession = (value: Session | null) => {
      if (!mounted) return;
      // The API refresh cookie may belong to an admin tab. Only buyer sessions
      // (onboarding) and seller sessions belong in this application.
      if (value && value.role !== "Buyer" && value.role !== "Seller") {
        updateSession(null);
        setOrders([]);
        setProfile({});
        // Clear this origin's cached session, without revoking the shared cookie.
        setSession(null);
        return;
      }
      updateSession(value);
    };
    const sync = () => applySession(restoreSession());
    window.addEventListener("stillgood:session-updated", sync);
    const restored = restoreSession();
    if (restored) applySession(restored);
    else void restoreSessionAsync().then(value => { if (value) applySession(value); });
    return () => {
      mounted = false;
      window.removeEventListener("stillgood:expired", expire);
      window.removeEventListener("stillgood:session-updated", sync);
    };
  }, [setOrders, setError, setProfile, updateSession]);
}
