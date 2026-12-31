import { orderDetailFromApi } from '../src/features/orders/mappers/orderMappers';

describe('Buyer pickup credentials', () => {
  it('maps the real API pickup record into order details', () => {
    const detail = orderDetailFromApi({
      order: { maDonHang: 42, loaiNhanHang: 'STORE_PICKUP', trangThaiDonHang: 'READY_FOR_PICKUP' },
      pickup: { maXacNhan: 'A1B2C3', hanNhan: '2026-11-13T12:00:00Z' },
    });
    expect(detail.order.pickupCode).toBe('A1B2C3');
    expect(detail.order.pickupDeadline).toBe('2026-11-13T12:00:00Z');
  });
  it('does not invent a pickup code for delivery orders', () => {
    expect(orderDetailFromApi({ order: { loaiNhanHang: 'DELIVERY' } }).order.pickupCode).toBeUndefined();
  });
  it('preserves legacy codes without truncating them to six characters', () => {
    const code = 'A1B2C3D4E5F60718293A';
    expect(orderDetailFromApi({ order: { maDonHang: 42 }, pickup: { maXacNhan: code } }).order.pickupCode).toBe(code);
  });
});

