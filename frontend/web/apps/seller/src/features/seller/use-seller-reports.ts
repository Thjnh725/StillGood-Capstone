"use client";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import {
  list,
  type Raw,
  raw,
  request,
  type Session,
  type Store,
} from "../../lib/api";
import { shiftIsoDate, validateRevenueRange } from "./revenue-range";

type Dependencies = {
  seller: boolean;
  session: Session | null;
  sellerStores: Store[];
  sellerStoresToken: string;
  sellerStore: number;
  range: { from: string; to: string };
  setDashboard: Dispatch<SetStateAction<Raw>>;
  setRevenue: Dispatch<SetStateAction<Raw[]>>;
  setError: Dispatch<SetStateAction<string>>;
};
export function useSellerReports({
  seller,
  session,
  sellerStores,
  sellerStoresToken,
  sellerStore,
  range,
  setDashboard,
  setRevenue,
  setError,
}: Dependencies) {
  const token = session?.accessToken;
  const ownsStore = !!token && sellerStoresToken === token
    && sellerStores.some(store => store.id === sellerStore);
  const { from, to } = range;
  useEffect(() => {
    if (!seller || !token || !ownsStore) return;
    if (validateRevenueRange({ from, to })) {
      setRevenue([]);
      return;
    }
    const controller = new AbortController();
    const options = {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    };
    const jobs = [
      { name: 'tổng quan', path: `/api/stores/${sellerStore}/dashboard`, apply: (value: unknown) => setDashboard(raw(value)) },
      { name: 'doanh thu', path: `/api/stores/${sellerStore}/revenue?from=${from}T00:00:00Z&to=${shiftIsoDate(to, 1)}T00:00:00Z`, apply: (value: unknown) => setRevenue(list(value)) },
    ];
    void Promise.allSettled(jobs.map(async job => {
      const value = await request(job.path, options);
      if (!controller.signal.aborted) job.apply(value);
    })).then(results => {
      if (controller.signal.aborted) return;
      const errors = results.flatMap((result, index) => result.status === 'rejected'
        ? [`Không tải được ${jobs[index].name} cửa hàng #${sellerStore}: ${result.reason instanceof Error ? result.reason.message : 'Vui lòng thử lại.'}`]
        : []);
      setError(errors.join(' '));
    });
    return () => controller.abort();
  }, [seller, token, ownsStore, sellerStore, from, to, setDashboard, setRevenue, setError]);
}
