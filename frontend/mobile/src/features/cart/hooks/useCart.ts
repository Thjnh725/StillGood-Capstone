import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSessionStore } from '@/core/auth/sessionStore';

import { getCart, removeCartItem, setCartItem } from '../api/cartApi';

export const CART_KEY = ['cart'] as const;

export function useCart() {
  const isBuyer = useSessionStore((s) => s.session?.role === 'Buyer');
  return useQuery({ queryKey: CART_KEY, queryFn: ({ signal }) => getCart(signal), enabled: isBuyer });
}

/** Thêm vào giỏ: API đặt số lượng tuyệt đối nên cộng với số đang có trong giỏ trước khi gửi. */
export function useAddToCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ lotId, quantity }: { lotId: number; quantity: number }) => {
      const cart = await qc.fetchQuery({ queryKey: CART_KEY, queryFn: ({ signal }) => getCart(signal), staleTime: 0 });
      const current = cart.lines.find((l) => l.lotId === lotId)?.quantity ?? 0;
      await setCartItem(lotId, current + quantity);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CART_KEY }),
  });
}

export function useSetCartQuantity() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ lotId, quantity }: { lotId: number; quantity: number }) => setCartItem(lotId, quantity),
    onSuccess: () => qc.invalidateQueries({ queryKey: CART_KEY }),
  });
}

export function useRemoveCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lotId: number) => removeCartItem(lotId),
    onSuccess: () => qc.invalidateQueries({ queryKey: CART_KEY }),
  });
}
