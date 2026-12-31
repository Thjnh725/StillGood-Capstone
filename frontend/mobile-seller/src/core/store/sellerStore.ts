import { create } from 'zustand';

export interface SellerStoreModel {
  maCuaHang: number;
  maNguoiBan: number;
  tenCuaHang: string;
  moTa?: string | null;
  hinhAnh?: string | null;
  diaChi: string;
  hotline?: string | null;
  gioLamViec?: string | null;
  kinhDo?: number | null;
  viDo?: number | null;
  maSoThue?: string | null;
  loaiHinhKinhDoanh?: string | null;
  trangThaiHoatDong: string;
  trangThaiXetDuyet: string;
  soSanPham?: number;
}

interface SellerStoreState {
  stores: SellerStoreModel[];
  activeStoreId: number | null;
  activeStore: SellerStoreModel | null;
  setStores: (stores: SellerStoreModel[]) => void;
  setActiveStoreId: (storeId: number) => void;
}

export const useSellerStore = create<SellerStoreState>((set) => ({
  stores: [],
  activeStoreId: null,
  activeStore: null,
  setStores: (stores) => {
    set((state) => {
      const activeId = state.activeStoreId && stores.some((s) => s.maCuaHang === state.activeStoreId)
        ? state.activeStoreId
        : stores[0]?.maCuaHang ?? null;
      const activeStore = stores.find((s) => s.maCuaHang === activeId) ?? null;
      return { stores, activeStoreId: activeId, activeStore };
    });
  },
  setActiveStoreId: (storeId) => {
    set((state) => {
      const activeStore = state.stores.find((s) => s.maCuaHang === storeId) ?? null;
      return { activeStoreId: storeId, activeStore };
    });
  },
}));

