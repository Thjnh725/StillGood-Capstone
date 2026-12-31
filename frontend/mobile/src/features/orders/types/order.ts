export type OrderSummary = {
  id: number; // MaDonHang
  groupId: string;
  storeId: number;
  storeName: string;
  receiveType: 'DELIVERY' | 'STORE_PICKUP' | string;
  status: string; // TrangThaiDonHang
  paymentStatus: string; // TrangThaiThanhToan
  total: number; // TongTien
  itemCount: number;
  previewName: string;
  previewImage: string;
  orderedAt: string;
  pickupDeadline?: string;
};

export type OrderLine = {
  id: number; // MaChiTietDonHang
  lotId: number;
  productId: number;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  expiry: string;
  reviewed: boolean;
  hasOpenComplaint: boolean;
};

export type OrderDetail = {
  order: OrderSummary & {
    receiverName: string;
    receiverPhone: string;
    address: string;
    goodsAmount: number;
    shippingFee: number;
    discount: number;
    note: string;
    pickupCode?: string;
  };
  storeAddress: string;
  storeHotline: string;
  lines: OrderLine[];
  history: { from: string; to: string; at: string; note: string }[];
};
