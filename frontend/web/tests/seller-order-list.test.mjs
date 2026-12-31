import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function screen(send) {
  const effects = [], timers = [], updates = [], calls = [];
  const exports = {};
  const source = fs.readFileSync(new URL('../apps/seller/src/features/orders/use-seller-orders.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText, {
    exports, URLSearchParams, AbortController, Error,
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
    require: name => name === 'react' ? {
      useState: () => [undefined, value => updates.push(value)],
      useEffect: fn => effects.push(fn), useEffectEvent: fn => fn,
    } : name.includes('use-visible-refresh') ? { useVisibleRefresh() {} } : {
      list: x => Array.isArray(x) ? x : [], raw: x => x ?? {}, num: x => Number(x) || 0,
      request: (url, options) => { calls.push({ url, options }); return send(url, options); },
    },
  });
  exports.useSellerOrders({ role: 'Seller', accessToken: 'seller-token' }, 7, 'pending', 'DELIVERY', '#9597', 3, 10, []);
  const cleanup = effects[0]();
  timers[0]();
  return { calls, updates, cleanup };
}

test('seller orders sends store, filters and pagination to API and retains whole-store counts', async () => {
  const data = { items: [{ maDonHang: 9597 }], counts: { all: 79, pending: 39 }, total: 39, page: 3 };
  const h = screen(async () => data);
  await new Promise(resolve => setImmediate(resolve));
  const params = new URL(h.calls[0].url, 'http://fixture').searchParams;
  assert.equal(params.get('storeId'), '7');
  assert.equal(params.get('status'), 'pending');
  assert.equal(params.get('receive'), 'DELIVERY');
  assert.equal(params.get('search'), '#9597');
  assert.equal(params.get('page'), '3');
  assert.equal(h.calls[0].options.headers.Authorization, 'Bearer seller-token');
  assert.equal(h.updates[0].data.counts.pending, 39);
  assert.equal(h.updates[0].data.total, 39);
  assert.equal(h.updates[0].data.items.length, 1);
  h.cleanup();
});

test('leaving seller/store/filter scope aborts the request and ignores its late response', async () => {
  let resolve;
  const h = screen(() => new Promise(done => { resolve = done; }));
  h.cleanup();
  resolve({ items: [{ maDonHang: 1 }], counts: { all: 99 } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls[0].options.signal.aborted, true);
  assert.equal(h.updates.length, 0);
});
