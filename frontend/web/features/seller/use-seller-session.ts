"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import {
  type Session,
  list,
  raw,
  request,
  setSession,
  str,
  ApiError,
  store,
  type Store,
} from "../../lib/api";

type Dependencies = {
  path: string;
  session: Session | null;
  setSellerRegistrationNeeded: Dispatch<SetStateAction<boolean>>;
  setSellerStep: Dispatch<SetStateAction<number>>;
  updateSession: Dispatch<SetStateAction<Session | null>>;
  setSellerStores: Dispatch<SetStateAction<Store[]>>;
  setSellerStore: Dispatch<SetStateAction<number>>;
  setSellerStoresToken: Dispatch<SetStateAction<string>>;
  setSellerAccessError: Dispatch<SetStateAction<string>>;
  sellerAccessRetry: number;
};
export function useSellerSession({
  path,
  session,
  setSellerRegistrationNeeded,
  setSellerStep,
  updateSession,
  setSellerStores,
  setSellerStore,
  setSellerStoresToken,
  setSellerAccessError,
  sellerAccessRetry,
}: Dependencies) {
  useEffect(() => {
    if (path !== "/nguoi-ban" || session?.role !== "Buyer") return;
    let alive = true;
    let sellerSessionReceived = false;
    request("/api/auth/seller-session", { method: "POST" })
      .then(async (value) => {
        if (!alive) return;
        sellerSessionReceived = true;
        const result = raw(value);
        const next = {
          accessToken: str(result.accessToken),
          fullName: str(result.fullName),
          role: str(result.role),
          expiresAt: str(result.expiresAt),
        };
        const currentStores = list(
          await request("/api/stores/mine", {
            headers: { Authorization: `Bearer ${next.accessToken}` },
          }),
        );
        if (!alive) return;
        if (
          !currentStores.length ||
          ["REJECTED", "REQUIRES_UPDATE"].includes(
            str(result.trangThaiXetDuyet),
          )
        ) {
          setSellerRegistrationNeeded(true);
          setSellerStep(0);
          return;
        }
        setSellerRegistrationNeeded(false);
        setSellerAccessError("");
        const shops = currentStores.map(store);
        setSellerStores(shops);
        setSellerStoresToken(next.accessToken);
        setSellerStore(shops[0].id);
        setSession(next);
        updateSession(next);
      })
      .catch((error) => {
        if (alive) {
          if (
            !sellerSessionReceived &&
            error instanceof ApiError &&
            error.status === 404
          ) {
            setSellerRegistrationNeeded(true);
          } else {
            setSellerRegistrationNeeded(false);
            setSellerAccessError(
              error instanceof Error
                ? error.message
                : "Không tải được kênh người bán.",
            );
          }
        }
      });
    return () => {
      alive = false;
    };
  }, [
    path,
    session,
    setSellerRegistrationNeeded,
    setSellerStep,
    updateSession,
    setSellerStores,
    setSellerStore,
    setSellerStoresToken,
    setSellerAccessError,
    sellerAccessRetry,
  ]);
}
