/** Lô hàng đang bán của một sản phẩm. Giá do server tính (Pricing.Calculate), mobile không tự tính. */
export type Lot = {
  expiryKind?: string;
  expiryLabelDate?: string;
  expiryPolicy?: string;
  id: number; // MaLo
  expiry: string; // HanSuDung
  stock: number; // SoLuongTon
  price: number; // price.giaBan
  originalPrice: number; // price.giaGoc
  discount: number; // price.phanTramGiam
  image?: string;
};

/** Phần tử của GET /api/products. Có sẵn giá bán thực tế và hạn dùng từ lô tối ưu. */
export type ProductSummary = {
  id: number; // MaSanPham
  storeId: number;
  storeName?: string;
  name: string;
  category: string;
  categoryId: number;
  originalPrice: number; // GiaGoc
  price?: number; // GiaHienTai
  discount?: number; // PhanTramGiamGia
  expiry?: string; // HanSuDungGanNhat
  image: string;
  unit: string;
  brand?: string;
  rating: number;
  reviewCount: number;
  soldCount: number;
};

/** GET /api/products/{id}: sản phẩm + các lô còn bán được. */
export type ProductDetail = ProductSummary & {
  description: string;
  images: string[];
  lots: Lot[];
};

export type Category = { id: number; name: string };

export type ProductPage = { page: number; pageSize: number; total: number; items: ProductSummary[] };
