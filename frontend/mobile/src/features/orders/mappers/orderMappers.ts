import { list, num, raw, str } from '@/shared/utils/parse';

import type { OrderDetail, OrderLine, OrderSummary } from '../types/order';

/** Nhãn trạng thái đơn của V2 (DonHang.TrangThaiDonHang). */
export const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  PENDING_CONFIRMATION: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chuẩn bị',
  READY_FOR_DELIVERY: 'Sẵn sàng giao',
  SHIPPING: 'Đang giao',
  READY_FOR_PICKUP: 'Chờ khách đến lấy',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
  RETURN_PENDING: 'Đang hoàn hàng',
  RETURNED: 'Đã hoàn hàng',
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  UNPAID: 'Chưa thanh toán',
  PAID: 'Đã thanh toán',
  REFUNDED: 'Đã hoàn tiền',
  PARTIALLY_REFUNDED: 'Hoàn một phần',
};

export const statusLabel = (code: string) => ORDER_STATUS_LABEL[code] ?? code;
export const paymentLabel = (code: string) => PAYMENT_STATUS_LABEL[code] ?? code;

export function orderSummaryFromApi(v: unknown): OrderSummary {
  const r = raw(v);
  return {
    id: num(r.maDonHang),
    groupId: str(r.maNhomDonHang),
    storeId: num(r.maCuaHang),
    storeName: str(r.storeName) || 'Cửa hàng',
    receiveType: str(r.loaiNhanHang),
    status: str(r.trangThaiDonHang),
    paymentStatus: str(r.trangThaiThanhToan),
    total: num(r.tongTien),
    itemCount: num(r.itemCount),
    previewName: str(r.previewName),
    previewImage: str(r.previewImage),
    orderedAt: str(r.ngayDatHang),
    pickupDeadline: str(r.hanNhan) || undefined,
  };
}

/** GET /api/orders trả mảng trần (20 đơn mỗi trang), không có tổng số. */
export function orderListFromApi(v: unknown): OrderSummary[] {
  return list(v).map(orderSummaryFromApi);
}

function orderLineFromApi(v: unknown): OrderLine {
  const r = raw(v);
  return {
    id: num(r.maChiTietDonHang),
    lotId: num(r.maLo),
    productId: num(r.maSanPham),
    name: str(r.tenSanPhamSnapshot),
    image: str(r.hinhAnhSnapshot),
    unitPrice: num(r.donGia),
    quantity: num(r.soLuong),
    lineTotal: num(r.thanhTien),
    expiry: str(r.hanSuDung),
    reviewed: r.daDanhGia === true,
    hasOpenComplaint: r.coKhieuNaiDangXuLy === true,
  };
}

/** GET /api/orders/{id}: { order, storeName, storeAddress, storeHotline, items, history, ... }. */
export function orderDetailFromApi(v: unknown): OrderDetail {
  const r = raw(v);
  const o = raw(r.order);
  const base = orderSummaryFromApi({ ...o, storeName: r.storeName, itemCount: list(r.items).length });
  const pickup = raw(r.pickup);
  return {
    order: {
      ...base,
      pickupDeadline: str(pickup.hanNhan) || undefined,
      receiverName: str(o.tenNguoiNhan),
      receiverPhone: str(o.sdtNguoiNhan),
      address: str(o.diaChiNhan),
      goodsAmount: num(o.tienHang),
      shippingFee: num(o.phiVanChuyen),
      discount: num(o.giamGia),
      note: str(o.ghiChu),
      pickupCode: str(pickup.maXacNhan) || undefined,
    },
    storeAddress: str(r.storeAddress),
    storeHotline: str(r.storeHotline),
    lines: list(r.items).map(orderLineFromApi),
    history: list(r.history).map((h) => ({
      from: str(h.trangThaiCu),
      to: str(h.trangThaiMoi),
      at: str(h.thoiGian),
      note: str(h.ghiChu),
    })),
  };
}
