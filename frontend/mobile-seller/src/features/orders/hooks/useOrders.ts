import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/core/api/httpClient';

export interface SellerOrder {
  maDonHang: number;
  maNhomDonHang: number;
  maCuaHang: number;
  loaiNhanHang: 'STORE_PICKUP' | 'DELIVERY';
  tenNguoiNhan: string;
  sdtNguoiNhan: string;
  diaChiNhan: string;
  tienHang: number;
  phiVanChuyen: number;
  giamPhiVanChuyen: number;
  giamGia: number;
  tongTien: number;
  trangThaiDonHang: string;
  trangThaiThanhToan: string;
  ngayDatHang: string;
  ghiChu?: string | null;
  storeName?: string | null;
  storeAddress?: string | null;
  itemCount?: number;
  previewImage?: string | null;
  thoiGianNhanDuKien?: string | null;
  hanNhan?: string | null;
}

export interface OrderItemDetail {
  maChiTietDonHang: number;
  maDonHang: number;
  maLo: number;
  tenSanPhamSnapshot: string;
  hinhAnhSnapshot?: string | null;
  donGia: number;
  soLuong: number;
  thanhTien: number;
  maSanPham: number;
  hanSuDung: string;
}

export interface SellerOrderDetailResponse {
  order: SellerOrder;
  storeName?: string | null;
  storeAddress?: string | null;
  storeHotline?: string | null;
  items: OrderItemDetail[];
}

export function useSellerOrders(page = 1) {
  return useQuery({
    queryKey: ['seller', 'orders', page],
    queryFn: async () => {
      const res = await http.get<SellerOrder[]>(`/api/orders?page=${page}`);
      return Array.isArray(res.data) ? res.data : [];
    },
    refetchInterval: 10_000,
  });
}

export function useSellerOrderDetail(orderId: number) {
  return useQuery({
    queryKey: ['seller', 'orders', 'detail', orderId],
    queryFn: async () => {
      const res = await http.get<SellerOrderDetailResponse>(`/api/orders/${orderId}`);
      return res.data;
    },
    enabled: !!orderId,
  });
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      orderId,
      status,
      note,
    }: {
      orderId: number;
      status: string;
      note?: string;
    }) => {
      const res = await http.patch(`/api/orders/${orderId}/status`, {
        trangThai: status,
        lyDo: note || `Người bán cập nhật trạng thái sang ${status}`,
      });
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['seller', 'orders'] });
      void queryClient.invalidateQueries({ queryKey: ['seller', 'dashboard'] });
    },
  });
}
