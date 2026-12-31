import { useQuery } from '@tanstack/react-query';

import { http } from '@/core/api/httpClient';
import { useSellerStore } from '@/core/store/sellerStore';

export interface DashboardData {
  orders: number;
  ordersTrend: number;
  pending: number;
  pendingTrend: number;
  completedRevenue: number;
  revenueTrend: number;
  expiredUnits: number;
  expiredTrend: number;
  expiringUnits: number;
  expiringTrend: number;
  trendLabel: string;
  expiryBuckets?: {
    expired: number;
    within3: number;
    within7: number;
    normal: number;
    total: number;
  };
}

export function useDashboard(storeId?: number | null) {
  const activeStoreId = useSellerStore((s) => s.activeStoreId);
  const targetId = storeId ?? activeStoreId;

  return useQuery({
    queryKey: ['seller', 'dashboard', targetId],
    queryFn: async () => {
      if (!targetId) return null;
      const res = await http.get<DashboardData>(`/api/stores/${targetId}/dashboard`);
      return res.data;
    },
    enabled: !!targetId,
    refetchInterval: 15_000,
  });
}

