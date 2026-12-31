import { apiRequest } from '@/core/api/httpClient';

import {
  categoriesFromApi,
  productDetailFromApi,
  productPageFromApi,
} from '../mappers/productMappers';
import type { Category, ProductDetail, ProductPage } from '../types/product';

export type ProductQuery = { search?: string; categoryId?: number; page?: number; pageSize?: number };

/** GET /api/products?search=&categoryId=&page=&pageSize= (công khai). */
export async function listProducts(q: ProductQuery, signal?: AbortSignal): Promise<ProductPage> {
  const data = await apiRequest({
    url: '/api/products',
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

/** GET /api/products/{id} (công khai): lô và giá hiện hành do server tính. */
export async function getProduct(id: number, signal?: AbortSignal): Promise<ProductDetail> {
  return productDetailFromApi(await apiRequest({ url: `/api/products/${id}`, signal }));
}

/** GET /api/categories (công khai; không đăng nhập thì chỉ trả danh mục dùng chung). */
export async function listCategories(signal?: AbortSignal): Promise<Category[]> {
  return categoriesFromApi(await apiRequest({ url: '/api/categories', signal }));
}
