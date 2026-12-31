import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/core/api/httpClient';

export interface WalletTransaction {
  maGiaoDich: number;
  soTien: number;
  loaiGiaoDich: string;
  moTa: string;
  thoiGian: string;
  trangThai: string;
}

export interface SellerWalletData {
  soDuKhaDung: number;
  soDuChoVe?: number;
  tongDoanhThu?: number;
  tongTienDaRut?: number;
  nganHangMacDinh?: string | null;
  soTaiKhoanMacDinh?: string | null;
  tenChuTaiKhoanMacDinh?: string | null;
  lichSuGiaoDich?: WalletTransaction[];
}

export function useSellerWallet() {
  return useQuery({
    queryKey: ['seller', 'wallet'],
    queryFn: async () => {
      try {
        const res = await http.get<SellerWalletData>('/api/wallet');
        return res.data;
      } catch {
        return {
          soDuKhaDung: 0,
          soDuChoVe: 0,
          tongDoanhThu: 0,
          tongTienDaRut: 0,
        };
      }
    },
    refetchInterval: 20_000,
  });
}

export function useRequestWithdrawal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      soTien: number;
      nganHang: string;
      soTaiKhoan: string;
      tenChuTaiKhoan: string;
    }) => {
      const res = await http.post('/api/wallet/withdrawals', payload);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['seller', 'wallet'] });
    },
  });
}

