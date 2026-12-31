import { pickupSlotFromApi } from '../pickup-options';
import type { ShippingEvaluation } from '../types/checkout';
export async function evaluateFulfillment(payload: unknown, signal?: AbortSignal): Promise<ShippingEvaluation> {
  try { return await apiRequest<ShippingEvaluation>({ url: '/api/shipping/evaluate', method: 'POST', data: payload, signal }); }
  catch (error) {
    const status = (error as { status?: number }).status;
    if (status !== 404 && status !== 405) throw error;
    let supported = false;
    try { await apiRequest({ url: '/api/shipping/evaluation-capabilities', method: 'GET', signal }); supported = true; }
    catch (probe) { if (![404, 405].includes((probe as { status: number }).status)) throw probe; }
    if (supported) throw error;
    const stores = (payload as { stores: { maCuaHang: number }[] }).stores;
    return { mode: 'UNSUPPORTED', confirmation: '', evaluatedAt: '', validUntil: '', options: stores.flatMap(s =>
      (['STANDARD', 'EXPRESS', 'STORE_PICKUP'] as const).map(method => ({ maCuaHang: s.maCuaHang, method, enforced: false,
        status: 'UNCONFIRMED' as const, canSelect: false, reasons: [{ code: 'LEGACY_API', message: 'API chưa hỗ trợ kiểm tra HSD/ETA mới; checkout dùng kiểm tra hiện hành.' , maLoList: [] }],
        fee: null, payableFee: null, etaFrom: null, etaTo: null, etaSource: 'UNAVAILABLE', feeSource: 'UNAVAILABLE', recommended: false }))) };
  }
}
import { apiRequest } from '@/core/api/httpClient';
import { list, num, raw, str } from '@/shared/utils/parse';

import type {
  AvailableVoucher,
  BuyerWalletInfo,
  CheckoutOrderSummary,
  CheckoutRequest,
  CheckoutResponse,
  CheckoutStatusResponse,
  DeliveryService,
  FulfillmentMethod,
  PaymentMethod,
  PaymentOptionsResponse,
  PickupSlotsResponse,
  ShippingFeeQuote,
  VoucherStackPreviewResponse,
} from '../types/checkout';

export async function getPaymentOptions(
  loaiNhanHang: FulfillmentMethod,
  maLoList: number[],
  signal?: AbortSignal,
): Promise<PaymentOptionsResponse> {
  const data = await apiRequest<unknown>({
    url: '/api/orders/payment-options',
    method: 'POST',
    data: { loaiNhanHang, maLoList },
    signal,
  });
  const r = raw(data);
  const rawList = Array.isArray(r.choPhep) ? (r.choPhep as string[]) : [];
  const choPhep: PaymentMethod[] = rawList
    .map((x) => String(x).toUpperCase())
    .filter((x): x is PaymentMethod => x === 'CASH' || x === 'MOMO' || x === 'WALLET');
  return {
    choPhep: choPhep.length ? choPhep : ['MOMO', 'WALLET', 'CASH'],
    lyDo: r.lyDo ? str(r.lyDo) : null,
  };
}

export async function calculateShippingFee(params: {
  maCuaHang: number;
  maDiaChi: number;
  trongLuongGram: number;
  loaiDichVu: DeliveryService;
  signal?: AbortSignal;
}): Promise<ShippingFeeQuote> {
  const data = await apiRequest<unknown>({
    url: '/api/shipping/calculate-fee',
    method: 'POST',
    data: {
      maCuaHang: params.maCuaHang,
      maDiaChi: params.maDiaChi,
      trongLuongGram: Math.max(1, Math.min(30000, Math.round(params.trongLuongGram))),
      loaiDichVu: params.loaiDichVu,
    },
    signal: params.signal,
  });
  const r = raw(data);
  return {
    phiVanChuyen: num(r.phiVanChuyen),
    khoangCachKm: num(r.khoangCachKm),
    loaiDichVu: (str(r.loaiDichVu) as DeliveryService) || params.loaiDichVu,
    duKienGiaoTu: str(r.duKienGiaoTu),
    duKienGiaoDen: str(r.duKienGiaoDen),
  };
}

export async function getPickupSlots(
  storeId: number,
  dateStr: string,
  signal?: AbortSignal,
): Promise<PickupSlotsResponse> {
  const data = await apiRequest<unknown>({
    url: `/api/stores/${storeId}/pickup-slots`,
    method: 'GET',
    params: { ngay: dateStr },
    signal,
  });
  const r = raw(data);
  const rawSlots = list(r.khungGio);
  return {
    ngay: str(r.ngay) || dateStr,
    khungGio: rawSlots.map((s) => pickupSlotFromApi(raw(s))),
  };
}

export async function getAvailableVouchers(lotIds: number[], signal?: AbortSignal): Promise<AvailableVoucher[]> {
  if (lotIds.length === 0) return [];
  const params = new URLSearchParams();
  for (const id of lotIds) {
    params.append('maLoList', String(id));
  }
  const data = await apiRequest<unknown>({
    url: `/api/vouchers/available?${params.toString()}`,
    method: 'GET',
    signal,
  });
  return list(data).map((v) => {
    const r = raw(v);
    return {
      maKhuyenMai: num(r.maKhuyenMai),
      ma: str(r.ma),
      tenChuongTrinh: str(r.tenChuongTrinh),
      moTa: r.moTa ? str(r.moTa) : null,
      phamVi: str(r.phamVi) === 'SAN' ? 'SAN' : 'CUA_HANG',
      maCuaHang: r.maCuaHang == null ? null : num(r.maCuaHang),
      loaiUuDai: str(r.loaiUuDai) === 'FREESHIP' ? 'FREESHIP' : 'GIAM_GIA',
      nguonTaiTro: str(r.nguonTaiTro) === 'PLATFORM' ? 'PLATFORM' : 'SELLER',
      loaiGiam: str(r.loaiGiam) === 'PHAN_TRAM' ? 'PHAN_TRAM' : 'SO_TIEN',
      giaTri: num(r.giaTri),
      giamToiDa: r.giamToiDa == null ? null : num(r.giamToiDa),
      donToiThieu: num(r.donToiThieu),
      hieuLucTu: str(r.hieuLucTu),
      hieuLucDen: str(r.hieuLucDen),
      duDieuKien: r.duDieuKien === true,
    };
  });
}

export async function previewVoucherStack(
  params: {
    maLoList: number[];
    stores?: { maCuaHang: number; ma?: string | null }[];
    maKhuyenMaiSan?: string | null;
    delivery?: { maCuaHang: number; maDiaChi: number; loaiDichVu: DeliveryService }[];
    maKhuyenMaiVanChuyen?: string | null;
  },
  signal?: AbortSignal,
): Promise<VoucherStackPreviewResponse> {
  const data = await apiRequest<unknown>({
    url: '/api/vouchers/preview-stack',
    method: 'POST',
    data: {
      maLoList: params.maLoList,
      stores: params.stores?.filter((s) => !!s.ma),
      maKhuyenMaiSan: params.maKhuyenMaiSan || null,
      delivery: params.delivery,
      maKhuyenMaiVanChuyen: params.maKhuyenMaiVanChuyen || null,
    },
    signal,
  });
  const r = raw(data);
  const stores = list(r.stores).map((s) => {
    const rawStore = raw(s);
    const rawV = rawStore.voucher ? raw(rawStore.voucher) : null;
    return {
      maCuaHang: num(rawStore.maCuaHang),
      voucher: rawV
        ? {
            ma: str(rawV.ma),
            hopLe: rawV.hopLe === true,
            lyDo: rawV.lyDo ? str(rawV.lyDo) : null,
            soTienGiam: num(rawV.soTienGiam),
            soTienGiamNguoiBan: num(rawV.soTienGiamNguoiBan),
            soTienGiamSan: num(rawV.soTienGiamSan),
            nguonTaiTro: rawV.nguonTaiTro ? str(rawV.nguonTaiTro) : null,
          }
        : null,
    };
  });
  const san = r.san
    ? {
        ma: str(raw(r.san).ma),
        hopLe: raw(r.san).hopLe === true,
        lyDo: raw(r.san).lyDo ? str(raw(r.san).lyDo) : null,
        soTienGiam: num(raw(r.san).soTienGiam),
        soTienGiamNguoiBan: num(raw(r.san).soTienGiamNguoiBan),
        soTienGiamSan: num(raw(r.san).soTienGiamSan),
        nguonTaiTro: raw(r.san).nguonTaiTro ? str(raw(r.san).nguonTaiTro) : null,
      }
    : null;
  const vanChuyen = r.vanChuyen
    ? {
        ma: str(raw(r.vanChuyen).ma),
        hopLe: raw(r.vanChuyen).hopLe === true,
        lyDo: raw(r.vanChuyen).lyDo ? str(raw(r.vanChuyen).lyDo) : null,
        soTienGiam: num(raw(r.vanChuyen).soTienGiam),
        soTienGiamNguoiBan: num(raw(r.vanChuyen).soTienGiamNguoiBan),
        soTienGiamSan: num(raw(r.vanChuyen).soTienGiamSan),
        nguonTaiTro: raw(r.vanChuyen).nguonTaiTro ? str(raw(r.vanChuyen).nguonTaiTro) : null,
      }
    : null;

  const phiVanChuyen: Record<number, number> = {};
  if (r.phiVanChuyen && typeof r.phiVanChuyen === 'object') {
    for (const [k, v] of Object.entries(r.phiVanChuyen as Record<string, unknown>)) {
      phiVanChuyen[Number(k)] = num(v);
    }
  }

  const giamPhiVanChuyen: Record<number, number> = {};
  if (r.giamPhiVanChuyen && typeof r.giamPhiVanChuyen === 'object') {
    for (const [k, v] of Object.entries(r.giamPhiVanChuyen as Record<string, unknown>)) {
      giamPhiVanChuyen[Number(k)] = num(v);
    }
  }

  return {
    stores,
    san,
    tongGiam: num(r.tongGiam),
    tongGiamNguoiBan: num(r.tongGiamNguoiBan),
    tongGiamSan: num(r.tongGiamSan),
    vanChuyen,
    phiVanChuyen,
    giamPhiVanChuyen,
  };
}

export async function submitCheckout(req: CheckoutRequest): Promise<CheckoutResponse> {
  const data = await apiRequest<unknown>({
    url: '/api/orders/checkout',
    method: 'POST',
    data: req,
  });
  const r = raw(data);
  const orders: CheckoutOrderSummary[] = list(r.orders).map((o) => {
    const rawO = raw(o);
    return {
      maDonHang: num(rawO.maDonHang),
      maNhomDonHang: str(rawO.maNhomDonHang),
      maCuaHang: num(rawO.maCuaHang),
      tienHang: num(rawO.tienHang),
      giamGia: num(rawO.giamGia),
      giamGiaNguoiBan: num(rawO.giamGiaNguoiBan),
      giamGiaSan: num(rawO.giamGiaSan),
      phiVanChuyen: num(rawO.phiVanChuyen),
      giamPhiVanChuyen: num(rawO.giamPhiVanChuyen),
      tongTien: num(rawO.tongTien),
      trangThaiDonHang: str(rawO.trangThaiDonHang),
      trangThaiThanhToan: str(rawO.trangThaiThanhToan),
    };
  });
  return {
    maNhomDonHang: str(r.maNhomDonHang),
    tongThanhToan: num(r.tongThanhToan),
    orders,
    soDuVi: r.soDuVi == null ? null : num(r.soDuVi),
  };
}

export async function getBuyerWallet(signal?: AbortSignal): Promise<BuyerWalletInfo | null> {
  try {
    const data = await apiRequest<unknown>({
      url: '/api/buyer-wallet',
      method: 'GET',
      signal,
    });
    const r = raw(data);
    return {
      soDu: num(r.soDu),
      tongNhan: num(r.tongNhan),
      tongDaDung: num(r.tongDaDung),
      trang: num(r.trang),
      coTrangSau: r.coTrangSau === true,
    };
  } catch {
    // If the wallet table is not yet migrated in the DB environment, return null
    return null;
  }
}

export async function createMomoPayment(
  params: string | { maNhomDonHang: string; returnUrl?: string },
): Promise<{
  maGiaoDich: number;
  payUrl: string | null;
  deeplink: string | null;
  qrCodeUrl: string | null;
}> {
  const payload = typeof params === 'string' ? { maNhomDonHang: params } : params;
  const data = await apiRequest<unknown>({
    url: '/api/payments/momo',
    method: 'POST',
    data: payload,
  });
  const r = raw(data);
  return {
    maGiaoDich: num(r.maGiaoDich),
    payUrl: r.payUrl ? str(r.payUrl) : null,
    deeplink: r.deeplink ? str(r.deeplink) : null,
    qrCodeUrl: r.qrCodeUrl ? str(r.qrCodeUrl) : null,
  };
}

export async function simulatePayment(
  maNhomDonHang: string,
  action: 'DEMO_SUCCESS' | 'DEMO_FAILED' | 'DEMO_CANCELLED' | 'DEMO_TIMEOUT',
): Promise<{ status: string; message: string }> {
  const data = await apiRequest<unknown>({
    url: '/api/payments/mock-simulate',
    method: 'POST',
    data: { maNhomDonHang, action },
  });
  const r = raw(data);
  return {
    status: str(r.status),
    message: str(r.message),
  };
}

export async function getCheckoutStatus(
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<CheckoutStatusResponse> {
  const data = await apiRequest<CheckoutStatusResponse>({
    url: `/api/orders/checkout/status/${encodeURIComponent(idempotencyKey)}`,
    signal,
  });
  return data;
}

