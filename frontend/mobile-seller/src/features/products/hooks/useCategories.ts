import { useQuery } from '@tanstack/react-query';

import { http } from '@/core/api/httpClient';

export interface Category {
  maDanhMuc: number;
  tenDanhMuc: string;
  moTa?: string | null;
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await http.get<Category[]>('/api/categories');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 60_000,
  });
}

