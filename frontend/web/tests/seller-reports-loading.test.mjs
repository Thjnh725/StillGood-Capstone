import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

for (const path of ['apps/seller/src/features/seller/use-seller-reports.ts', 'features/seller/use-seller-reports.ts']) {
  function setup() {
    const effects = [], requests = [], dashboard = [], revenue = [], errors = [];
    const exports = {};
    const code = ts.transpileModule(fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText;
    vm.runInNewContext(code, { exports, AbortController, Promise, Error, require: name => {
      if (name === 'react') return { useEffect: (run, deps) => effects.push({ run, deps }) };
      if (name === '../../lib/api') return {
        raw: value => value, list: value => value,
        request: (url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
      };
      if (name === './revenue-range') return { validateRevenueRange: () => '', shiftIsoDate: () => '2026-11-16' };
      throw new Error(name);
    } });
    exports.useSellerReports({ seller: true, session: { accessToken: 'test' }, sellerStores: [{ id: 32 }],
      sellerStoresToken: 'test', sellerStore: 32, range: { from: '2026-11-09', to: '2026-11-15' },
      setDashboard: value => dashboard.push(value), setRevenue: value => revenue.push(value), setError: value => errors.push(value) });
    const cleanup = effects[0].run();
    return { requests, dashboard, revenue, errors, cleanup };
  }
  test(`${path}: successful Dashboard remains available when Revenue times out`, async () => {
    const state = setup();
    state.requests[0].resolve({ orders: 152 });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.dashboard[0].orders, 152);
    state.requests[1].reject(new Error('Timeout'));
    await new Promise(resolve => setImmediate(resolve));
    assert.match(state.errors[0], /doanh thu.*#32.*Timeout/);
    assert.equal(state.dashboard.length, 1);
    state.cleanup();
  });
  test(`${path}: cleanup aborts both requests and ignores stale completion/errors`, async () => {
    const state = setup();
    state.cleanup();
    assert.ok(state.requests.every(request => request.options.signal.aborted));
    state.requests[0].resolve({ orders: 1 });
    state.requests[1].reject(new Error('Aborted'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.dashboard.length, 0);
    assert.equal(state.errors.length, 0);
  });
}
