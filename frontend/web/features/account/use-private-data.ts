"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef } from "react";
import { useVisibleRefresh } from "../../packages/shared/use-visible-refresh";
import {
  cart,
  type CartLine,
  list,
  num,
  type Raw,
  raw,
  request,
  type Session,
  type Store,
  store,
} from "../../lib/api";

type Dependencies = {
  sellerProductPage: number;
  sellerStore: number;
  sellerStoresToken: string;
  setSellerStoresToken: Dispatch<SetStateAction<string>>;
  session: Session | null;
  seller: boolean;
  setOrders: Dispatch<SetStateAction<Raw[]>>;
  setOrdersState: Dispatch<SetStateAction<{ token: string; loading: boolean; error: string }>>;
  setProfile: Dispatch<SetStateAction<Raw>>;
  setComplaints: Dispatch<SetStateAction<Raw[]>>;
  setStores: Dispatch<SetStateAction<Store[]>>;
  setSellerStore: Dispatch<SetStateAction<number>>;
  setSellerProducts: Dispatch<SetStateAction<Raw[]>>;
  setSellerProductTotal: Dispatch<SetStateAction<number>>;
  setLots: Dispatch<SetStateAction<Raw[]>>;
  setAlerts: Dispatch<SetStateAction<Raw[]>>;
  setCartRows: Dispatch<SetStateAction<CartLine[]>>;
  setCartState: Dispatch<SetStateAction<{ token: string; loading: boolean; error: string }>>;
  setAddresses: Dispatch<SetStateAction<Raw[]>>;
  setDeliveryMethods: Dispatch<SetStateAction<Raw[]>>;
};
export function usePrivateData({
  sellerProductPage,
  sellerStore,
  sellerStoresToken,
  setSellerStoresToken,
  session,
  seller,
  setOrders,
  setOrdersState,
  setProfile,
  setComplaints,
  setStores,
  setSellerStore,
  setSellerProducts,
  setSellerProductTotal,
  setLots,
  setAlerts,
  setCartRows,
  setCartState,
  setAddresses,
  setDeliveryMethods,
}: Dependencies) {
  const generation = useRef({ value: 0 });
  useVisibleRefresh(session && ["Buyer", "Seller"].includes(session.role) ? session.accessToken : "", async (signal) => {
    if (!session) return;
    const current = generation.current.value;
    const data = await request("/api/orders", {
      signal,
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    if (!signal.aborted && current === generation.current.value) {
      const next = list(data);
      setOrders((previous) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    }
  });
  useEffect(() => {
    const pending = generation.current;
    return () => {
      pending.value++;
    };
  }, [session, sellerStore]);
  async function refreshPrivate(requestedSellerPage = sellerProductPage) {
    if (!session) return;
    const current = ++generation.current.value;
    const fetchPrivate = (path: string) =>
      request(path, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
    if (["Staff", "Admin"].includes(session.role)) {
      const [complaints, profile] = await Promise.all([
        fetchPrivate("/api/complaints"),
        fetchPrivate("/api/profile"),
      ]);
      if (current === generation.current.value) {
        setComplaints(list(complaints));
        setProfile(raw(profile));
      }
      return;
    }
    setOrdersState({ token: session.accessToken, loading: true, error: "" });
    if (!seller) setCartState({ token: session.accessToken, loading: true, error: "" });
    const results = await Promise.allSettled([
      fetchPrivate("/api/orders"),
      fetchPrivate("/api/profile"),
      fetchPrivate("/api/complaints"),
      ...(seller
        ? [
            fetchPrivate("/api/stores/mine"),
            sellerStore && sellerStoresToken === session.accessToken
              ? fetchPrivate(
                  `/api/products/mine?storeId=${sellerStore}&page=${requestedSellerPage}&pageSize=50`,
                )
              : Promise.resolve({ items: [], total: 0 }),
            fetchPrivate("/api/inventory/alerts"),
          ]
        : [
            fetchPrivate("/api/cart"),
            fetchPrivate("/api/addresses"),
            fetchPrivate("/api/shipping/methods"),
          ]),
    ]);
    if (current !== generation.current.value) return;
    const values = results.map((x) =>
      x.status === "fulfilled" ? x.value : null,
    );
    if (results[0].status === "fulfilled") {
      setOrders(list(values[0]));
      setOrdersState({ token: session.accessToken, loading: false, error: "" });
    } else {
      setOrdersState({ token: session.accessToken, loading: false, error: results[0].reason instanceof Error ? results[0].reason.message : "Không tải được đơn hàng." });
    }
    if (results[1].status === "fulfilled") setProfile(raw(values[1]));
    if (results[2].status === "fulfilled") setComplaints(list(values[2]));
    if (seller) {
      if (results[3].status === "fulfilled") {
        setStores(list(values[3]).map(store));
        setSellerStoresToken(session.accessToken);
        setSellerStore((old) =>
          list(values[3]).some((s) => num(s.maCuaHang) === old)
            ? old
            : num(list(values[3])[0]?.maCuaHang),
        );
      }
      if (results[4].status === "fulfilled") {
        const ps = list(values[4]);
        setSellerProducts(ps);
        setSellerProductTotal(num(raw(values[4]).total));
        const lotResults = await Promise.allSettled(
          ps.map((p) =>
            fetchPrivate(`/api/lots?productId=${num(p.maSanPham)}`),
          ),
        );
        if (current !== generation.current.value) return;
        setLots(
          lotResults.flatMap((r) =>
            r.status === "fulfilled" ? list(r.value) : [],
          ),
        );
        const lotError = lotResults.find((r) => r.status === "rejected");
        if (lotError?.status === "rejected") throw lotError.reason;
      }
      if (results[5].status === "fulfilled") setAlerts(list(values[5]));
    } else {
      if (results[3].status === "fulfilled") {
        setCartRows(cart(values[3]));
        setCartState({ token: session.accessToken, loading: false, error: "" });
      } else {
        setCartState({ token: session.accessToken, loading: false, error: results[3].reason instanceof Error ? results[3].reason.message : "Không tải được giỏ hàng." });
      }
      if (results[4].status === "fulfilled") setAddresses(list(values[4]));
      setDeliveryMethods(
        results[5].status === "fulfilled" ? list(values[5]) : [],
      );
    }
    const failed = results.find((x) => x.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  }
  return { refreshPrivate };
}
