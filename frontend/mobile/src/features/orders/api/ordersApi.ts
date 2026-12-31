import { apiRequest } from '@/core/api/httpClient';

import { orderDetailFromApi, orderListFromApi } from '../mappers/orderMappers';
import type { OrderDetail, OrderSummary } from '../types/order';

/** GET /api/orders?page= (20 đơn mỗi trang, mới nhất trước). */
export async function listOrders(page: number, signal?: AbortSignal): Promise<OrderSummary[]> {
  return orderListFromApi(await apiRequest({ url: '/api/orders', params: { page }, signal }));
}

export async function getOrder(id: number, signal?: AbortSignal): Promise<OrderDetail> {
  return orderDetailFromApi(await apiRequest({ url: `/api/orders/${id}`, signal }));
}
