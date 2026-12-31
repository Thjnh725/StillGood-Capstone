"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { sellerApplicationComplete } from "./seller-application";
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

// Seller-app fork of the buyer app's useSellerSession: the buyer app only runs
// this on its "/nguoi-ban" route; this whole app IS that flow, so the gate is
// just "logged in as Buyer", not a path check.
type Dependencies = {
  session: Session | null;
  setSellerRegistrationNeeded: Dispatch<SetStateAction<boolean>>;
  setSellerStep: Dispatch<SetStateAction<number>>;
  updateSession: Dispatch<SetStateAction<Session | null>>;
  setSellerStores: Dispatch<SetStateAction<Store[]>>;
  setSellerStore: Dispatch<SetStateAction<number>>;
  setSellerStoresToken: Dispatch<SetStateAction<string>>;
  setSellerAccessError: Dispatch<SetStateAction<string>>;
  sellerAccessRetry: number;
  setSellerReviewStatus: Dispatch<SetStateAction<string>>;
  setSellerReviewReason: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string>>;
};
export function useSellerSession({
  session,
  setSellerRegistrationNeeded,
  setSellerStep,
  updateSession,
  setSellerStores,
  setSellerStore,
  setSellerStoresToken,
  setSellerAccessError,
  sellerAccessRetry,
  setSellerReviewStatus,
  setSellerReviewReason,
  setError,
}: Dependencies) {
  useEffect(() => {
    if (session?.role === "Seller") {
      let active = true;
      const headers = { Authorization: `Bearer ${session.accessToken}` };
      Promise.all([request("/api/profile", { headers }), request("/api/stores/mine", { headers })])
        .then(([profile, stores]) => {
          if (!active) return;
          // Existing approval remains valid when older profiles lack newer fields.
          // SellerPage separately checks store approval before showing the dashboard.
          if (str(raw(profile).trangThaiXetDuyet) === "APPROVED") return;
          if (sellerApplicationComplete({ ...raw(profile), store: list(stores)[0] })) return;
          // A Seller token cannot submit the Buyer-only registration endpoint.
          // Reauthenticate as Buyer to resume the saved application safely.
          setSession(null);
          updateSession(null);
          setSellerRegistrationNeeded(true);
          setError("Hồ sơ người bán chưa đầy đủ. Vui lòng đăng nhập lại bằng tài khoản người mua để bổ sung thông tin.");
        })
        .catch(() => { /* Existing data loading reports connection errors. */ });
      return () => { active = false; };
    }
    if (session?.role !== "Buyer") return;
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
        const profile = raw(await request("/api/profile"));
        if (!alive) return;
        if (
          !currentStores.length ||
          (str(result.trangThaiXetDuyet) !== "APPROVED" && !sellerApplicationComplete(profile.sellerApplication)) ||
          ["REJECTED", "REQUIRES_UPDATE"].includes(
            str(result.trangThaiXetDuyet),
          )
        ) {
          setSellerRegistrationNeeded(true);
          setSellerStep(0);
          setSellerReviewStatus(str(result.trangThaiXetDuyet));
          setSellerReviewReason(str(result.lyDoTuChoi));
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
            setSellerReviewStatus("");
            setSellerReviewReason("");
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
    session,
    setSellerRegistrationNeeded,
    setSellerStep,
    updateSession,
    setSellerStores,
    setSellerStore,
    setSellerStoresToken,
    setSellerAccessError,
    sellerAccessRetry,
    setSellerReviewStatus,
    setSellerReviewReason,
    setError,
  ]);
}
