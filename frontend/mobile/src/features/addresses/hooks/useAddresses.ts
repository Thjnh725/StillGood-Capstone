import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSessionStore } from '@/core/auth/sessionStore';

import { createAddress, deleteAddress, listAddresses, updateAddress } from '../api/addressApi';
import type { Address, AddressInput } from '../types/address';

export const ADDRESSES_KEY = ['addresses'] as const;

export function useAddresses() {
  const isBuyer = useSessionStore((s) => s.session?.role === 'Buyer');
  return useQuery({
    queryKey: ADDRESSES_KEY,
    queryFn: ({ signal }) => listAddresses(signal),
    enabled: isBuyer,
  });
}

export function useCreateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: AddressInput) => createAddress(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ADDRESSES_KEY });
      qc.invalidateQueries({ queryKey: ['checkout', 'fulfillment'] });
      qc.invalidateQueries({ queryKey: ['checkout', 'legacy-quotes'] });
      qc.invalidateQueries({ queryKey: ['checkout', 'voucher-stack'] });
    },
  });
}

export function useUpdateAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: AddressInput }) => updateAddress(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ADDRESSES_KEY });
      qc.invalidateQueries({ queryKey: ['checkout', 'fulfillment'] });
      qc.invalidateQueries({ queryKey: ['checkout', 'legacy-quotes'] });
      qc.invalidateQueries({ queryKey: ['checkout', 'voucher-stack'] });
    },
  });
}

export function useDeleteAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteAddress(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ADDRESSES_KEY });
    },
  });
}

export function useSetDefaultAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (address: Address) =>
      updateAddress(address.id, {
        diaChi: address.address,
        tenNguoiNhan: address.recipientName,
        sdt: address.phone,
        macDinh: true,
        kinhDo: address.longitude,
        viDo: address.latitude,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ADDRESSES_KEY });
    },
  });
}
