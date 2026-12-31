import { formatLotExpiry } from '../src/shared/utils/lot-expiry-display';
import { lotFromApi } from '../src/features/products/mappers/productMappers';

describe('Expiry label and UTC cutoff', () => {
  it('shows label date instead of next-day exclusive cutoff', () => {
    expect(formatLotExpiry({ hanSuDung: '2026-11-14T17:00:00Z', loaiHanSuDung: 'DATE_ONLY', ngayHanSuDungTrenNhan: '2026-11-14', maChinhSachHanSuDung: 'TEST_ONLY' })).toBe('14/11/2026');
    const lot = lotFromApi({ maLo: 1, hanSuDung: '2026-11-14T17:00:00Z', loaiHanSuDung: 'DATE_ONLY', ngayHanSuDungTrenNhan: '2026-11-14', maChinhSachHanSuDung: 'TEST_ONLY' });
    expect(formatLotExpiry(lot)).toBe('14/11/2026');
    expect(lot.expiry).toBe('2026-11-14T17:00:00Z');
  });
  it('retains legacy instants and displays explicit time in Vietnam', () => {
    expect(formatLotExpiry({ expiry: '2026-11-13T17:15:00' })).toBe(formatLotExpiry({ expiry: '2026-11-14T00:15:00+07:00' }));
  });
});
