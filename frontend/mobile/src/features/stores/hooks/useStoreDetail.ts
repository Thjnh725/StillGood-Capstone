import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { getStoreDetail, getStoreProducts, type StoreProductsQuery } from '../api/storeApi';

const PAGE_SIZE = 20;

export function useStoreDetail(id: number) {
  return useQuery({
    queryKey: ['store', id],
    queryFn: ({ signal }) => getStoreDetail(id, signal),
    enabled: Number.isFinite(id) && id > 0,
    staleTime: 60_000,
  });
}

export function useStoreProducts(
  id: number,
  query: Omit<StoreProductsQuery, 'page' | 'pageSize'>,
) {
  return useInfiniteQuery({
    queryKey: ['store', id, 'products', query.search ?? '', query.categoryId ?? null],
    queryFn: ({ pageParam, signal }) =>
      getStoreProducts(id, { ...query, page: pageParam, pageSize: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * PAGE_SIZE < last.total ? last.page + 1 : undefined,
    placeholderData: keepPreviousData,
    enabled: Number.isFinite(id) && id > 0,
  });
}

