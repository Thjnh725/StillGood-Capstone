import { apiRequest } from '@/core/api/httpClient';

import { cartFromApi } from '../mappers/cartMappers';
import type { Cart } from '../types/cart';

export async function getCart(signal?: AbortSignal): Promise<Cart> {
  return cartFromApi(await apiRequest({ url: '/api/cart', signal }));
}

/** PUT /api/cart/items: ĐẶT số lượng của lô trong giỏ (không cộng dồn). Server kiểm tra tồn kho và hạn dùng. */
export async function setCartItem(lotId: number, quantity: number): Promise<void> {
  await apiRequest({ url: '/api/cart/items', method: 'PUT', data: { maLo: lotId, soLuong: quantity } });
}

export async function removeCartItem(lotId: number): Promise<void> {
  await apiRequest({ url: `/api/cart/items/${lotId}`, method: 'DELETE' });
}
