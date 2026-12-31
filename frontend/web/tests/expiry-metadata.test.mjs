import './helpers/register-ts-resolve.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { labelDateTimeToUtc } = await import('../lib/expiry-input.ts');
const { formatLotExpiry } = await import('../lib/lot-expiry-display.ts');
const { lotExpiry } = await import('../apps/seller/src/features/seller/lot-expiry.ts');

test('explicit label time requires a time and converts Vietnam independently of device zone', () => {
  assert.equal(labelDateTimeToUtc('2026-11-14T00:15'), '2026-11-13T17:15:00.000Z');
  assert.equal(labelDateTimeToUtc('2028-02-29T23:59'), '2028-02-29T16:59:00.000Z');
  assert.equal(labelDateTimeToUtc('2026-12-31T23:59'), '2026-12-31T16:59:00.000Z');
  assert.equal(labelDateTimeToUtc('2026-11-14'), '');
  assert.equal(labelDateTimeToUtc('2026-02-29T10:00'), '');
});
test('approved date-only displays label day, without extending or changing cutoff', () => {
  const lot = { hanSuDung: '2026-11-14T17:00:00Z', loaiHanSuDung: 'DATE_ONLY', ngayHanSuDungTrenNhan: '2026-11-14', maChinhSachHanSuDung: 'TEST_ONLY' };
  assert.equal(formatLotExpiry(lot), '14/11/2026');
  assert.equal(lotExpiry(lot, Date.parse('2026-11-14T16:59:59Z')).group, 'today');
  assert.equal(lotExpiry(lot, Date.parse('2026-11-14T17:00:00Z')).group, 'expired');
  assert.equal(lot.hanSuDung, '2026-11-14T17:00:00Z');
});
test('metadata without trusted policy does not replace legacy display', () => {
  const legacy = { hanSuDung: '2026-11-14T00:00:00' };
  assert.equal(formatLotExpiry(legacy), formatLotExpiry({ ...legacy, loaiHanSuDung: 'DATE_ONLY', ngayHanSuDungTrenNhan: '2026-11-13' }));
});
