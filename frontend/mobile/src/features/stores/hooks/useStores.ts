import { useQuery } from '@tanstack/react-query';

import { http } from '@/core/api/httpClient';

import type { Store } from '../types/store';

interface ApiStoreCategory {
  maDanhMuc: number;
  tenDanhMuc: string;
  soSanPham: number;
}

interface ApiStoreItem {
  maCuaHang: number;
  tenCuaHang: string;
  moTa?: string | null;
  hinhAnh?: string | null;
  diaChi: string;
  viDo?: number | null;
  kinhDo?: number | null;
  soSanPham?: number | null;
  danhMuc?: ApiStoreCategory[] | null;
  hotline?: string | null;
  gioLamViec?: string | null;
  tamKhoa?: boolean | null;
}

interface ApiStoresResponse {
  value: ApiStoreItem[];
  Count: number;
}

export function useStores() {
  return useQuery({
    queryKey: ['stores'],
    queryFn: async (): Promise<Store[]> => {
      const res = await http.get<ApiStoresResponse | ApiStoreItem[]>('/api/stores');
      const rawList: ApiStoreItem[] = Array.isArray(res.data) ? res.data : (res.data?.value ?? []);

      return rawList.map((item: ApiStoreItem) => ({
        id: item.maCuaHang,
        name: item.tenCuaHang,
        description: item.moTa || undefined,
        image: item.hinhAnh || undefined,
        address: item.diaChi,
        latitude: item.viDo || undefined,
        longitude: item.kinhDo || undefined,
        productCount: item.soSanPham ?? 0,
        categories: (item.danhMuc ?? []).map((c: ApiStoreCategory) => ({
          id: c.maDanhMuc,
          name: c.tenDanhMuc,
          count: c.soSanPham,
        })),
        hotline: item.hotline || undefined,
        hours: item.gioLamViec || undefined,
        isLocked: item.tamKhoa === true,
      }));
    },
    staleTime: 60_000,
  });
}
