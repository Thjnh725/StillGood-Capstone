import './helpers/register-ts-resolve.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { ApiError } from '../lib/api.ts';

async function run(send, request = async () => { throw new ApiError('Not Found', 404); }) {
  const effects = [], timers = [];
  let result;
  const exports = {};
  const source = fs.readFileSync(new URL('../features/checkout/use-fulfillment.ts', import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, Date, JSON, Error, Promise,
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    window: { addEventListener() {}, removeEventListener() {} },
    setInterval() {}, clearInterval() {}, clearTimeout() {},
    setTimeout(fn, delay) { if (delay === 250) timers.push(fn); },
    require(name) {
      if (name === 'react') return { useEffect(fn) { effects.push(fn); }, useState(initial) { return [initial ?? 0, value => { if (typeof value !== 'function') result = value; }]; } };
      if (name === '../../lib/api') return { ApiError, send, request, raw: x => x };
      throw new Error(name);
    },
  });
  exports.useFulfillment(JSON.stringify({ stores: [{ maCuaHang: 1 }] }), true);
  effects.forEach(fn => fn()); timers.forEach(fn => fn());
  for (let i = 0; i < 12; i++) await Promise.resolve();
  return result;
}

for (const mode of ['DISABLED', 'SHADOW', 'ENFORCE']) test(`Web preserves server ${mode} without converting unknown to eligible`, async () => {
  const data = { mode, options: [{ status: 'UNCONFIRMED', canSelect: false, enforced: mode === 'ENFORCE' }] };
  assert.equal((await run(async () => data)).data, data);
});
test('Web old API fallback is explicitly unsupported, never safety-approved', async () => {
  const result = await run(async () => { throw new ApiError('Not found', 404); });
  assert.equal(result.data.mode, 'UNSUPPORTED');
  assert.equal(result.data.options.length, 3);
  assert.ok(result.data.options.every(o => !o.canSelect && o.enforced === false && o.status === 'UNCONFIRMED'));
});
test('Web missing lot on capable API does not trigger legacy fallback', async () => {
  const result = await run(async () => { throw new ApiError('Lot not found', 404); }, async () => ({ supported: true }));
  assert.equal(result.error, 'Lot not found'); assert.equal(result.data, undefined);
});
for (const status of [0, 401, 403, 409, 500]) test(`Web does not downgrade ${status}`, async () => {
  const result = await run(async () => { throw new ApiError('Failure', status); });
  assert.equal(result.error, 'Failure'); assert.equal(result.data, undefined);
});
