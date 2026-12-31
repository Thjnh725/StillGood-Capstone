import { parseLotInput } from '../src/features/products/lot-input';
import { formatLotExpiry } from '../src/shared/utils/lot-expiry-display';

describe('Seller explicit expiry and label display', () => {
  it('sends the exact Vietnam label time as UTC', () => {
    const value = parseLotInput({ manufacture: '', expiry: '2028-02-29T00:15', quantity: '1', discount: '10', code: 'TEST' }, new Date('2026-01-01T00:00:00Z'), 10000);
    expect(value.hanSuDung).toBe('2028-02-28T17:15:00.000Z');
    expect(formatLotExpiry({ hanSuDung: value.hanSuDung })).toBe(formatLotExpiry({ hanSuDung: '2028-02-29T00:15:00+07:00' }));
  });
  it('does not invent a time for a date-only label', () => {
    expect(() => parseLotInput({ manufacture: '', expiry: '2028-02-29', quantity: '1', discount: '10', code: 'TEST' }, new Date('2026-01-01T00:00:00Z'), 10000)).toThrow();
  });
  it('displays an approved label date, not its next-day cutoff', () => {
    expect(formatLotExpiry({ hanSuDung: '2026-11-14T17:00:00Z', loaiHanSuDung: 'DATE_ONLY', ngayHanSuDungTrenNhan: '2026-11-14', maChinhSachHanSuDung: 'TEST_ONLY' })).toBe('14/11/2026');
  });
});
