import { list, num, raw, str } from '@/shared/utils/parse';

import type { Category, Lot, ProductDetail, ProductPage, ProductSummary } from '../types/product';

export function productSummaryFromApi(v: unknown): ProductSummary {
  const r = raw(v);
  return {
    id: num(r.maSanPham),
    storeId: num(r.maCuaHang),
    storeName: str(r.tenCuaHang) || undefined,
    name: str(r.tenSanPham),
    category: str(r.tenDanhMuc) || 'Khác',
    categoryId: num(r.maDanhMuc),
    originalPrice: num(r.giaGoc),
    price: r.giaHienTai !== undefined && r.giaHienTai !== null ? num(r.giaHienTai) : undefined,
    discount: r.phanTramGiamGia !== undefined && r.phanTramGiamGia !== null ? num(r.phanTramGiamGia) : undefined,
    expiry: r.hanSuDungGanNhat !== undefined && r.hanSuDungGanNhat !== null ? str(r.hanSuDungGanNhat) : undefined,
    image: str(r.hinhAnh),
    unit: str(r.donViTinh) || 'Hộp',
    brand: str(r.thuongHieu) || undefined,
    rating: num(r.diemDanhGiaTrungBinh) || 5.0,
    reviewCount: num(r.soLuotDanhGia),
    soldCount: num(r.soldCount),
  };
}

export function lotFromApi(v: unknown): Lot {
  const r = raw(v);
  const price = raw(r.price);
  return {
    id: num(r.maLo),
    expiry: str(r.hanSuDung),
    expiryKind: str(r.loaiHanSuDung), expiryLabelDate: str(r.ngayHanSuDungTrenNhan), expiryPolicy: str(r.maChinhSachHanSuDung),
    stock: num(r.soLuongTon),
    price: num(price.giaBan),
    originalPrice: num(price.giaGoc),
    discount: num(price.phanTramGiam),
    image: str(r.hinhAnh) || undefined,
  };
}

/** Phản hồi GET /api/products/{id}: { product, soldCount, anhPhu, lots }. */
export function productDetailFromApi(v: unknown): ProductDetail {
  const r = raw(v);
  const product = raw(r.product);
  const summary = productSummaryFromApi({
    ...product,
    soldCount: r.soldCount ?? product.soldCount,
    diemDanhGiaTrungBinh: r.diemDanhGiaTrungBinh ?? product.diemDanhGiaTrungBinh,
    soLuotDanhGia: r.soLuotDanhGia ?? product.soLuotDanhGia,
  });
  const extra = Array.isArray(r.anhPhu) ? (r.anhPhu as unknown[]).map(String) : [];
  const lots = list(r.lots)
    .map(lotFromApi)
    .sort((a, b) => a.price - b.price);
  const best = lots[0];
  return {
    ...summary,
    price: summary.price ?? best?.price,
    discount: summary.discount ?? best?.discount,
    expiry: summary.expiry ?? best?.expiry,
    description: str(product.moTa),
    brand: str(product.thuongHieu) || undefined,
    images: [summary.image, ...extra].filter(Boolean),
    lots,
  };
}

export function productPageFromApi(v: unknown): ProductPage {
  const r = raw(v);
  return {
    page: num(r.page) || 1,
    pageSize: num(r.pageSize),
    total: num(r.total),
    items: list(r.items).map(productSummaryFromApi),
  };
}

export function categoriesFromApi(v: unknown): Category[] {
  return list(v).map((c) => ({ id: num(c.maDanhMuc), name: str(c.tenDanhMuc) }));
}

/** Lô rẻ nhất còn bán được; undefined nếu sản phẩm không còn lô nào. */
export function bestLot(product: ProductDetail): Lot | undefined {
  return product.lots[0];
}
