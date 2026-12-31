import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutBlockers } from '../features/checkout/checkout-blockers.ts';

const base = {
  groups: [{ storeId: 1, storeName: 'Shop', method: 'DELIVERY', service: 'STANDARD', pickupReady: false }],
  options: [{ maCuaHang: 1, method: 'STANDARD', enforced: false, canSelect: false }],
  methods: [], hasAddress: true, loading: false, evaluated: true, unavailable: false,
  busy: false, voucherPending: false, calculatingFee: false,
};
test('advisory evaluation does not block the existing checkout when methods have not loaded', () => {
  assert.deepEqual(checkoutBlockers(base), []);
  assert.ok(checkoutBlockers({ ...base, options: [{ ...base.options[0], enforced: true }] }).length);
});
test('checkout explains missing service, address, pickup slot and disabled selected service', () => {
  assert.match(checkoutBlockers({ ...base, groups: [{ ...base.groups[0], service: '' }] }).join(), /Tiêu chuẩn.*Hỏa tốc.*Shop/);
  assert.match(checkoutBlockers({ ...base, hasAddress: false }).join(), /địa chỉ/);
  assert.match(checkoutBlockers({ ...base, groups: [{ ...base.groups[0], method: 'STORE_PICKUP' }] }).join(), /ngày và khung giờ/);
  assert.match(checkoutBlockers({ ...base, methods: [{ code: 'STANDARD', enabled: false }, { code: 'EXPRESS', enabled: true }] }).join(), /chưa được hỗ trợ/);
});
test('loading, errors, unavailable products and quote work keep checkout blocked', () => {
  for (const change of [{ loading: true }, { evaluated: false }, { evaluationError: 'Timeout' },
    { unavailable: true }, { calculatingFee: true }, { voucherPending: true }, { busy: true }])
    assert.ok(checkoutBlockers({ ...base, ...change }).length);
});
