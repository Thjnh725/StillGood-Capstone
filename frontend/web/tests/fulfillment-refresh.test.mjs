import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

test('checkout does not poll; focus, visibility, business-boundary and explicit refresh remain', async () => {
  const effects = [], timers = [], events = [], requests = [];
  let intervals = 0;
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(new URL('../features/checkout/use-fulfillment.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  class FixedDate extends Date { static now() { return Date.parse('2026-11-16T05:00:00Z'); } }
  vm.runInNewContext(code, {
    exports, Date: FixedDate,
    document: { hidden: false, addEventListener: name => events.push(name), removeEventListener() {} },
    window: { addEventListener: name => events.push(name), removeEventListener() {} },
    setTimeout: (run, delay) => { timers.push({ run, delay }); return timers.length; }, clearTimeout() {},
    setInterval: () => { intervals++; }, clearInterval() {},
    require: name => name === 'react' ? {
      useState: initial => [initial, () => {}], useEffect: run => effects.push(run),
    } : name === '../../lib/api' ? {
      ApiError: class extends Error {}, raw: value => value,
      send: async (...args) => { requests.push(args); return { options: [] }; },
    } : (() => { throw new Error(name); })(),
  });
  exports.useFulfillment('{"items":[],"stores":[]}', true);
  const cleanups = effects.map(run => run());
  assert.equal(intervals, 0);
  assert.ok(events.includes('focus') && events.includes('visibilitychange'));
  assert.ok(events.includes('stillgood:fulfillment-updated'));
  const initial = timers.find(timer => timer.delay === 250);
  await initial.run();
  assert.equal(requests.length, 1);
  assert.equal(timers.filter(timer => timer.delay <= 60_000).length, 1);
  assert.ok(timers.some(timer => timer.delay === 6 * 3600_000 + 1));
  cleanups.forEach(cleanup => cleanup?.());
});

test('checkout refreshes at server expiry and after returning from a hidden tab', () => {
  const effects = [], timers = [], removed = [], updates = [];
  const listeners = new Map();
  const payload = '{"items":[],"stores":[]}';
  const now = Date.parse('2026-11-16T05:00:00Z');
  let stateIndex = 0;
  const document = {
    hidden: false,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => removed.push(name),
  };
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(new URL('../features/checkout/use-fulfillment.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  class FixedDate extends Date { static now() { return now; } }
  vm.runInNewContext(code, {
    exports, Date: FixedDate, document,
    window: {
      addEventListener: (name, fn) => listeners.set(name, fn),
      removeEventListener: name => removed.push(name),
    },
    setTimeout: (run, delay) => { timers.push({ run, delay }); return timers.length; }, clearTimeout() {},
    require: name => name === 'react' ? {
      useEffect: run => effects.push(run),
      useState: () => [stateIndex++ === 0
        ? { key: `${payload}|0`, data: { validUntil: '2026-11-16T05:02:00Z' } } : 0,
        update => updates.push(update)],
    } : { raw: value => value },
  });
  exports.useFulfillment(payload, true);
  // Only the expiry effect is needed; the request effect is exercised above.
  const cleanup = effects[0]();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, 120_050);
  timers[0].run();
  assert.equal(updates.length, 1);
  document.hidden = true;
  listeners.get('visibilitychange')();
  assert.equal(updates.length, 1);
  document.hidden = false;
  listeners.get('visibilitychange')();
  assert.equal(updates.length, 2);
  assert.equal(updates[1](4), 5);
  cleanup();
  assert.deepEqual(removed.sort(), ['focus', 'visibilitychange']);
});
