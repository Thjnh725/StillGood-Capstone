import { list, num, product, raw, publicRequest, store } from "../../lib/api.ts";
import type { Catalog } from "../../lib/catalog-cache.ts";

export type CatalogFilters = {
  search?: string;
  categoryId?: number;
  sort?: string;
  minDiscount?: number;
  ids?: number[];
  minDays?: number;
  maxDays?: number;
  expiryLevel?: string;
};

export function buildProductsQuery(page: number, filters?: CatalogFilters): string {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "20",
  });
  const search = filters?.search?.trim();
  if (search) params.set("search", search);
  if (filters?.categoryId && filters.categoryId > 0) {
    params.set("categoryId", String(filters.categoryId));
  }
  if (filters?.sort && filters.sort !== "featured") {
    params.set("sort", filters.sort);
  }
  if (filters?.minDiscount && filters.minDiscount > 0) {
    params.set("minDiscount", String(filters.minDiscount));
  }
  if (filters?.ids !== undefined) {
    params.set("ids", filters.ids.join(","));
  }
  if (filters?.minDays !== undefined) params.set("minDays", String(filters.minDays));
  if (filters?.maxDays !== undefined) params.set("maxDays", String(filters.maxDays));
  if (filters?.expiryLevel) params.set("expiryLevel", filters.expiryLevel);
  return `/api/products?${params.toString()}`;
}

export async function loadCatalogPage(
  page: number,
  filters?: CatalogFilters,
  signal?: AbortSignal,
): Promise<Catalog> {
  const [categories, stores, response] = await Promise.all([
    publicRequest("/api/categories", { signal }),
    publicRequest("/api/stores", { signal }),
    publicRequest(buildProductsQuery(page, filters), { signal }),
  ]);
  const value = raw(response);
  if (!Array.isArray(value.items) || !Number.isFinite(value.total)) {
    throw new Error("Dữ liệu danh sách sản phẩm không hợp lệ.");
  }
  const cats = list(categories);
  return {
    categories: cats,
    stores: list(stores).map(store),
    products: value.items.map((item) => product(raw(item), cats)),
    total: num(value.total),
  };
}
