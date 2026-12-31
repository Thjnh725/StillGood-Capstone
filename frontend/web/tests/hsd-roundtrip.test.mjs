import test from 'node:test';
import assert from 'node:assert/strict';
import { apiTime } from '../lib/datetime.ts';
import { parseLotInput } from '../../mobile-seller/src/features/products/lot-input.ts';

test('existing Web date-only conversion represents midnight UTC, not end of Vietnam day', () => {
  for (const day of ['2026-11-14', '2026-12-31', '2028-02-29', '2026-04-30']) {
    const submitted = new Date(day).toISOString();
    const stored = submitted.slice(0, 19); // DATETIME2(0), read back without Kind/zone
    assert.equal(apiTime(stored), Date.parse(submitted));
    const vietnam = new Date(apiTime(stored) + 7 * 3600_000).toISOString();
    assert.equal(vietnam.slice(0, 10), day);
    assert.equal(vietnam.slice(11, 19), '07:00:00');
  }
});

test('Mobile Seller explicit Vietnam time survives UTC storage and API read', () => {
  for (const expiry of ['2026-12-31T23:59', '2027-01-01T00:15', '2028-02-29T00:15', '2026-05-01T00:15']) {
    const payload = parseLotInput({ manufacture: '', expiry, quantity: '1', discount: '10', code: 'TEST' }, new Date('2026-01-01T00:00:00Z'), 10000);
    assert.equal(apiTime(payload.hanSuDung.slice(0, 19)), Date.parse(`${expiry}:00+07:00`));
  }
});

test('legacy API UTC and explicit offsets retain their instant across Vietnam midnight', () => {
  for (const stored of ['2026-11-13T16:59:59', '2026-11-13T17:00:00', '2026-12-31T17:00:00']) {
    assert.equal(apiTime(stored), Date.parse(`${stored}Z`));
  }
  assert.equal(apiTime('2026-11-14T00:00:00+07:00'), apiTime('2026-11-13T17:00:00'));
});
