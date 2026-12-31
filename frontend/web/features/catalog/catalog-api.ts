"use client";
import { list, num, type Product, product, publicRequest, type Raw, raw, request, str } from "../../lib/api.ts";
import { availableProduct } from "../../lib/product-availability.ts";

export async function enrich(p: Product): Promise<Product> {
  const d = raw(await request(`/api/products/${p.id}`));
  return applyDetail(p, d);
}

/** A direct product link needs only one response, including its lots and images. */
export async function loadProductDetail(id: number, categories: Raw[], signal?: AbortSignal): Promise<Product> {
  const d = raw(await publicRequest(`/api/products/${id}`, { signal }));
  const images = Array.isArray(d.anhPhu) ? d.anhPhu.map(String) : [];
  return applyDetail(product(raw(d.product), categories, num(d.soldCount), images), d);
}

function applyDetail(p: Product, d: Raw): Product {
  const liveProduct = raw(d.product);
  const liveLots = list(d.lots).map((x) => ({
    id: num(x.maLo),
    expiry: str(x.hanSuDung),
    availableUntil: str(x.availableUntil) || undefined,
    stock: num(x.soLuongTon),
    price: num(raw(x.price).giaBan),
    discount: num(raw(x.price).phanTramGiam),
  }));
  const best = [...liveLots].sort((a, b) => a.price - b.price)[0];
  const result = {
    ...p,
    rating: num(liveProduct.diemDanhGiaTrungBinh ?? p.rating),
    reviewCount: num(liveProduct.soLuotDanhGia ?? p.reviewCount),
    soldCount: num(d.soldCount ?? p.soldCount),
    lots: liveLots,
    price: best?.price ?? null,
    discount: best?.discount ?? 0,
  };
  return availableProduct(result, Date.now()) ?? { ...result, lots: [], price: null, discount: 0 };
}
