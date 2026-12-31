import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useSessionStore } from '@/core/auth/sessionStore';

import { getOrder, listOrders } from '../api/ordersApi';

const PAGE_SIZE = 20;

export function useOrderList() {
  const isBuyer = useSessionStore((s) => s.session?.role === 'Buyer');
  return useInfiniteQuery({
    queryKey: ['orders', 'list'],
    queryFn: ({ pageParam, signal }) => listOrders(pageParam, signal),
    initialPageParam: 1,
    // API không trả tổng số: một trang đầy 20 đơn nghĩa là có thể còn trang sau.
    getNextPageParam: (last, all) => (last.length >= PAGE_SIZE ? all.length + 1 : undefined),
    enabled: isBuyer,
  });
}

export function useOrderDetail(id: number) {
  return useQuery({ queryKey: ['orders', 'detail', id], queryFn: ({ signal }) => getOrder(id, signal), enabled: Number.isFinite(id) });
}
