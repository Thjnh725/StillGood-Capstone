import { parseLotInput } from '../src/features/products/lot-input';

const now = new Date('2026-11-11T10:00:00Z');
const valid = { manufacture: '2026-11-10', expiry: '2026-11-12T23:59', quantity: '8', discount: '25', code: 'BATCH-1' };

test('preserves precise Vietnam expiry, manufacture date, quantity and price', () => {
  const result = parseLotInput(valid, now, 10000);
  expect(result.hanSuDung).toBe('2026-11-12T16:59:00.000Z');
  expect(result.ngaySanXuat).toBe('2026-11-10T00:00:00Z');
  expect(result.soLuong).toBe(8);
  expect(result.donGiaBan).toBe(7500);
  expect(result.maLoCuaNguoiBan).toBe('BATCH-1');
});

test.each([
  { expiry: '2026-02-30T10:00' }, { expiry: '2026-11-12T25:00' },
  { expiry: '2026-11-10T10:00' }, { manufacture: '2026-11-12' },
  { manufacture: '2026-02-30' }, { quantity: '1.5' }, { quantity: '-1' },
  { quantity: '' }, { discount: '101' }, { code: '' },
])('rejects invalid lot input %j', (change) => {
  expect(() => parseLotInput({ ...valid, ...change }, now, 10000)).toThrow();
});

test('absent manufacture date remains unknown', () => {
  expect(parseLotInput({ ...valid, manufacture: '' }, now, 10000).ngaySanXuat).toBeUndefined();
});
