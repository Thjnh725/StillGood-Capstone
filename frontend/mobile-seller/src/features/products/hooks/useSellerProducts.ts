import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/core/api/httpClient';
import { useSellerStore } from '@/core/store/sellerStore';

import { useCategories } from './useCategories';
import {
  normalizeSellerLot,
  normalizeSellerProductsResponse,
  sortSellerLots,
} from '../mappers/sellerProductMappers';

export interface SellerProductLot {
  maLo: number;
  maSanPham: number;
  maLoCuaNguoiBan?: string | null;
  soLuongBanDau: number;
  soLuongHienTai: number;
  ngaySanXuat?: string | null;
  hanSuDung: string;
  loaiHanSuDung?: string;
  ngayHanSuDungTrenNhan?: string;
  maChinhSachHanSuDung?: string;
  donGiaGoc: number;
  donGiaHienTai: number;
  phanTramGiamGia: number;
  trangThai?: string | null;
}

export interface SellerProduct {
  maSanPham: number;
  maCuaHang: number;
  tenSanPham: string;
  moTa?: string | null;
  giaGoc: number;
  donViTinh?: string | null;
  hinhAnh?: string | null;
  hinhAnhChinh?: string | null;
  anhPhu?: string[];
  danhSachHinhAnh?: string[];
  maDanhMuc: number;
  tenDanhMuc?: string | null;
  trangThai: boolean;
  lots?: SellerProductLot[];
}

export interface SellerProductsResponse {
  items: SellerProduct[];
  totalCount: number;
  page: number;
  pageSize: number;
}

async function fetchLotsForProducts(productIds: number[]): Promise<Map<number, SellerProductLot[]>> {
  const map = new Map<number, SellerProductLot[]>();
  const batchSize = 6;

  for (let i = 0; i < productIds.length; i += batchSize) {
    const batch = productIds.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      batch.map((id) => http.get<unknown[]>(`/api/lots?productId=${id}`)),
    );
    results.forEach((result, idx) => {
      const productId = batch[idx];
      if (productId !== undefined && result.status === 'fulfilled' && Array.isArray(result.value.data)) {
        const lots = sortSellerLots(result.value.data.map(normalizeSellerLot));
        map.set(productId, lots);
      }
    });
  }

  return map;
}

export function useSellerProducts(page = 1) {
  const activeStoreId = useSellerStore((s) => s.activeStoreId);
  const { data: categories = [] } = useCategories();

  return useQuery({
    queryKey: ['seller', 'products', activeStoreId, page],
    queryFn: async () => {
      const url = activeStoreId
        ? `/api/products/mine?page=${page}&pageSize=30&storeId=${activeStoreId}`
        : `/api/products/mine?page=${page}&pageSize=30`;
      const res = await http.get<any>(url);
      const rawItems = Array.isArray(res.data?.items) ? res.data.items : [];
      const missingLotsIds = rawItems
        .filter((item: any) => !Array.isArray(item?.lots))
        .map((item: any) => Number(item?.maSanPham))
        .filter((id: number) => Number.isFinite(id) && id > 0);

      const lotsByProductId =
        missingLotsIds.length > 0 ? await fetchLotsForProducts(missingLotsIds) : undefined;

      const categoryMap = new Map(categories.map((c) => [c.maDanhMuc, c.tenDanhMuc]));
      return normalizeSellerProductsResponse(res.data, categoryMap, lotsByProductId);
    },
    enabled: !!activeStoreId,
  });
}

export function useProductLots(productId: number) {
  return useQuery({
    queryKey: ['seller', 'lots', productId],
    queryFn: async () => {
      const res = await http.get<unknown[]>(`/api/lots?productId=${productId}`);
      const lots = Array.isArray(res.data) ? res.data.map(normalizeSellerLot) : [];
      return sortSellerLots(lots);
    },
    enabled: !!productId,
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      tenSanPham: string;
      moTa?: string;
      giaGoc: number;
      donViTinh: string;
      maDanhMuc: number;
      maCuaHang: number;
      hinhAnh?: string;
      anhPhu?: string[];
      maSKU?: string;
      thuongHieu?: string;
    }) => {
      const res = await http.post('/api/products', {
        maDanhMuc: payload.maDanhMuc,
        maCuaHang: payload.maCuaHang,
        tenSanPham: payload.tenSanPham,
        donViTinh: payload.donViTinh,
        giaGoc: payload.giaGoc,
        hinhAnh: payload.hinhAnh,
        moTa: payload.moTa,
        maSKU: payload.maSKU,
        thuongHieu: payload.thuongHieu,
        anhPhu: payload.anhPhu,
      });
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['seller', 'products'] });
    },
  });
}

export function useCreateLot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      maSanPham: number;
      hanSuDung: string;
      ngaySanXuat?: string;
      ngayNhap: string;
      soLuong: number;
      donGiaBan: number;
      phanTramGiamGia: number;
      donViTinh?: string;
      maLoCuaNguoiBan?: string;
    }) => {
      const body = {
        maSanPham: payload.maSanPham,
        maLoCuaNguoiBan: payload.maLoCuaNguoiBan || `LOT-${Date.now().toString().slice(-4)}`,
        donViTinh: payload.donViTinh || 'gói',
        ngayNhap: payload.ngayNhap,
        ngaySanXuat: payload.ngaySanXuat,
        hanSuDung: payload.hanSuDung,
        loaiHanSuDung: 'DATE_TIME',
        hanSuDungThoiDiem: payload.hanSuDung,
        soLuongNhap: payload.soLuong,
        phanTramGiamToiThieu: payload.phanTramGiamGia,
        phanTramGiamToiDa: payload.phanTramGiamGia,
        giaBan: payload.donGiaBan,
      };
      const res = await http.post('/api/lots', body);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['seller', 'lots', vars.maSanPham] });
      void queryClient.invalidateQueries({ queryKey: ['seller', 'products'] });
    },
  });
}

export function useUpdateLotPrice() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      lotId: number;
      productId: number;
      price: number;
      discountPercent: number;
    }) => {
      const res = await http.put(`/api/lots/${payload.lotId}/price`, {
        phanTramGiam: payload.discountPercent,
        giaBan: payload.price,
        tuDong: false,
        lyDo: 'Người bán cập nhật giá từ StillGood Seller Mobile',
      });
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['seller', 'lots', vars.productId] });
      void queryClient.invalidateQueries({ queryKey: ['seller', 'products'] });
    },
  });
}
