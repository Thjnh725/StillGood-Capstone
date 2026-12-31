"use client";
import {
  useEffect,
  useEffectEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import { type Session } from "../../lib/api";

type Dependencies = {
  session: Session | null;
  sellerStore: number;
  sellerStoresToken: string;
  perform: (action: () => Promise<void>) => Promise<void>;
  refreshPrivate: () => Promise<void>;
  setError: Dispatch<SetStateAction<string>>;
};
export function usePrivateRefresh({
  session,
  sellerStore,
  sellerStoresToken,
  refreshPrivate,
  setError,
}: Dependencies) {
  // A role switch must load its data even if another action is busy.
  const syncPrivate = useEffectEvent(() => {
    void refreshPrivate().catch((error) =>
      setError(
        error instanceof Error
          ? error.message
          : "Không tải được dữ liệu tài khoản.",
      ),
    );
  });
  useEffect(() => {
    if (session) syncPrivate();
  }, [session, sellerStore, sellerStoresToken]);
}
