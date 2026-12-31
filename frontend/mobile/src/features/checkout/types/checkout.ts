export type FulfillmentMethod = 'DELIVERY' | 'STORE_PICKUP';
export type DeliveryService = 'STANDARD' | 'EXPRESS';
export type PaymentMethod = 'CASH' | 'MOMO' | 'WALLET';

export interface CheckoutPickupSlot {
  maCuaHang: number;
  maKhungGio: number;
  ngayNhan: string; // YYYY-MM-DD
}

export interface CheckoutStoreChoice {
  maCuaHang: number;
  loaiNhanHang: FulfillmentMethod;
  maDiaChi?: number | null;
  loaiDichVu?: DeliveryService | null;
  pickupSlot?: CheckoutPickupSlot | null;
  maKhuyenMai?: string | null;
}

export interface CheckoutRequest {
  xacNhanGiaoHang?: string | null;
  loaiNhanHang?: FulfillmentMethod | null;
  maDiaChi?: number | null;
  maDVVC?: number | null;
  pickupSlots?: CheckoutPickupSlot[] | null;
  ghiChu?: string | null;
  phuongThucThanhToan: PaymentMethod;
  loaiDichVu?: DeliveryService | null;
  maLoList?: number[] | null;
  maKhuyenMai?: string | null;
  stores?: CheckoutStoreChoice[] | null;
  maKhuyenMaiSan?: string | null;
  maKhuyenMaiVanChuyen?: string | null;
  maYeuCauThanhToan?: string | null;
  items?: { maLo: number; soLuong: number }[] | null;
}

export interface FulfillmentOption {
  enforced?: boolean;
  maCuaHang: number;
  method: 'STANDARD' | 'EXPRESS' | 'STORE_PICKUP';
  status: 'ELIGIBLE' | 'CAUTION' | 'INELIGIBLE' | 'UNCONFIRMED';
  canSelect: boolean;
  reasons: { code: string; message: string; maLoList: number[] }[];
  fee: number | null;
  payableFee: number | null;
  distanceKm?: number | null;
  etaFrom: string | null;
  etaTo: string | null;
  etaSource: string;
  feeSource: string;
  recommended: boolean;
}
export interface ShippingEvaluation {
  mode?: string;
  legacyQuotes?: Record<string, ShippingFeeQuote>;
  options: FulfillmentOption[];
  confirmation: string;
  evaluatedAt: string;
  validUntil: string;
}

export interface CheckoutOrderSummary {
  maDonHang: number;
  maNhomDonHang: string;
  maCuaHang: number;
  tienHang: number;
  giamGia: number;
  giamGiaNguoiBan: number;
  giamGiaSan: number;
  phiVanChuyen: number;
  giamPhiVanChuyen: number;
  tongTien: number;
  trangThaiDonHang: string;
  trangThaiThanhToan: string;
}

export interface CheckoutResponse {
  maNhomDonHang: string;
  tongThanhToan: number;
  orders: CheckoutOrderSummary[];
  soDuVi?: number | null;
}

export interface PaymentOptionsResponse {
  choPhep: PaymentMethod[];
  lyDo: string | null;
}

export interface ShippingFeeQuote {
  phiVanChuyen: number;
  khoangCachKm: number;
  loaiDichVu: DeliveryService;
  duKienGiaoTu: string;
  duKienGiaoDen: string;
}

export interface PickupSlotItem {
  maKhungGio: number;
  gioBatDau: string;
  gioKetThuc: string;
}

export interface PickupSlotsResponse {
  ngay: string;
  khungGio: PickupSlotItem[];
}

export interface AvailableVoucher {
  maKhuyenMai: number;
  ma: string;
  tenChuongTrinh: string;
  moTa?: string | null;
  phamVi: 'CUA_HANG' | 'SAN';
  maCuaHang?: number | null;
  loaiUuDai: 'GIAM_GIA' | 'FREESHIP';
  nguonTaiTro: 'SELLER' | 'PLATFORM';
  loaiGiam: 'SO_TIEN' | 'PHAN_TRAM';
  giaTri: number;
  giamToiDa?: number | null;
  donToiThieu: number;
  hieuLucTu: string;
  hieuLucDen: string;
  duDieuKien: boolean;
}

export interface VoucherPart {
  ma: string;
  hopLe: boolean;
  lyDo?: string | null;
  soTienGiam: number;
  soTienGiamNguoiBan: number;
  soTienGiamSan: number;
  nguonTaiTro?: string | null;
}

export interface StoreVoucherPart {
  maCuaHang: number;
  voucher?: VoucherPart | null;
}

export interface VoucherStackPreviewResponse {
  stores: StoreVoucherPart[];
  san?: VoucherPart | null;
  tongGiam: number;
  tongGiamNguoiBan: number;
  tongGiamSan: number;
  vanChuyen?: VoucherPart | null;
  phiVanChuyen?: Record<number, number> | null;
  giamPhiVanChuyen?: Record<number, number> | null;
}

export interface BuyerWalletInfo {
  soDu: number;
  tongNhan: number;
  tongDaDung: number;
  trang: number;
  coTrangSau: boolean;
}

export interface PersistedCheckoutIntent {
  idempotencyKey: string;
  userId: number;
  createdAt: string;
  signature: string;
  items: { lotId: number; quantity: number }[];
  addressId: number | null;
  paymentMethod: PaymentMethod;
  platformVoucher: string;
  shippingVoucher: string;
  storeVouchers: Record<number, string>;
  storeFulfillment: Record<number, FulfillmentMethod>;
  storeService: Record<number, DeliveryService>;
  storeSlotId: Record<number, number | null>;
  storeNote: Record<number, string>;
}

export interface CheckoutStatusOrderSummary {
  maDonHang: number;
  maNhomDonHang: string;
  maCuaHang: number;
  tienHang: number;
  phiVanChuyen: number;
  tongTien: number;
  trangThaiDonHang: string;
  trangThaiThanhToan: string;
  ngayDatHang: string;
}

export interface CheckoutStatusResponse {
  found: boolean;
  maYeuCau: string;
  maNhomDonHang?: string;
  tongThanhToan?: number;
  phuongThuc?: PaymentMethod;
  trangThai?: string;
  thoiGianTao?: string;
  orders?: CheckoutStatusOrderSummary[];
}

export type CheckoutRecoveryStatus = 'IDLE' | 'RECONCILING' | 'ORDER_CONFIRMED' | 'RESTORED' | 'DISCARDED';

export interface CheckoutRecoveryInfo {
  status: CheckoutRecoveryStatus;
  message?: string | null;
  recoveredOrder?: {
    groupId: string;
    total: number;
    ordersCount: number;
  } | null;
}
