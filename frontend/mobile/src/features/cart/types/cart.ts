/** Dòng giỏ hàng, theo GET /api/cart của V2. Giỏ gắn với lô (MaLo), không phải sản phẩm hay biến thể. */
export type CartLine = {
  cartItemId: number; // MaChiTietGioHang
  lotId: number; // MaLo
  productId: number;
  storeId: number;
  storeName: string;
  name: string;
  image: string;
  quantity: number;
  price: number; // giá bán hiện hành do server tính
  originalPrice: number;
  discount: number;
  expiry: string;
  /** false khi lô đã hết hạn, hết hàng hoặc sản phẩm ngừng bán: không được thanh toán. */
  available: boolean;
  pickupDeadline?: string; // hanNhanToiDa
  weightGrams?: number;
};

export type Cart = { lines: CartLine[]; total: number };
