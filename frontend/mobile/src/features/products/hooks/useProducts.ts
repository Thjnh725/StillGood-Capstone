import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { getProduct, listCategories, listProducts, type ProductQuery } from '../api/productsApi';

const PAGE_SIZE = 20;

export function useProductList(query: Omit<ProductQuery, 'page' | 'pageSize'>) {
  return useInfiniteQuery({
    queryKey: ['products', 'list', query.search ?? '', query.categoryId ?? null],
    queryFn: ({ pageParam, signal }) => listProducts({ ...query, page: pageParam, pageSize: PAGE_SIZE }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * PAGE_SIZE < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

export function useProductDetail(id: number, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ['products', 'detail', id],
    queryFn: ({ signal }) => getProduct(id, signal),
    enabled: options.enabled ?? Number.isFinite(id),
    // Giá và tồn kho thay đổi theo thời gian: không giữ lâu.
    staleTime: 30_000,
  });
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: ({ signal }) => listCategories(signal), staleTime: 10 * 60_000 });
}
