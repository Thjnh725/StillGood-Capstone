import { apiRequest } from '@/core/api/httpClient';
import { productPageFromApi } from '@/features/products/mappers/productMappers';
import type { ProductPage } from '@/features/products/types/product';
import { list, num, raw, str } from '@/shared/utils/parse';

import type { Store, StoreCategory } from '../types/store';

export async function getStoreDetail(id: number, signal?: AbortSignal): Promise<Store> {
  const data = await apiRequest({ url: `/api/stores/${id}`, signal });
  const r = raw(data);
  return {
    id: num(r.maCuaHang),
    name: str(r.tenCuaHang),
    description: str(r.moTa) || undefined,
    image: str(r.hinhAnh) || undefined,
    address: str(r.diaChi),
    latitude: r.viDo != null ? num(r.viDo) : undefined,
    longitude: r.kinhDo != null ? num(r.kinhDo) : undefined,
    joinedAt: str(r.ngayThamGia) || undefined,
    productCount: num(r.soSanPham),
    categories: list(r.danhMuc).map((c): StoreCategory => {
      const cr = raw(c);
      return {
        id: num(cr.maDanhMuc),
        name: str(cr.tenDanhMuc),
        count: num(cr.soSanPham),
      };
    }),
    hotline: str(r.hotline) || undefined,
    hours: str(r.gioLamViec) || undefined,
    isLocked: Boolean(r.tamKhoa),
  };
}

export interface StoreProductsQuery {
  search?: string;
  categoryId?: number;
  page?: number;
  pageSize?: number;
}

export async function getStoreProducts(
  id: number,
  q: StoreProductsQuery,
  signal?: AbortSignal,
): Promise<ProductPage> {
  const data = await apiRequest({
    url: `/api/stores/${id}/products`,
    params: {
      search: q.search?.trim() || undefined,
      categoryId: q.categoryId,
      page: q.page ?? 1,
      pageSize: q.pageSize ?? 20,
    },
    signal,
  });
  return productPageFromApi(data);
}

