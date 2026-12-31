import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function setup(key, refresh) {
  const events = new Map();
  let tick, cleanup, cleared = false;
  const document = { hidden: false, addEventListener: (k, f) => events.set(k, f), removeEventListener: k => events.delete(k) };
  const navigator = { onLine: true };
  const window = {
    setInterval(fn, ms) { assert.equal(ms, 5000); tick = fn; return 1; },
    clearInterval() { cleared = true; },
    addEventListener: (k, f) => events.set(k, f), removeEventListener: k => events.delete(k),
  };
  const exports = {};
  const source = fs.readFileSync(new URL("../packages/shared/use-visible-refresh.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, window, document, navigator, AbortController,
    require: () => ({ useEffect: fn => { cleanup = fn(); }, useEffectEvent: fn => fn }),
  });
  exports.useVisibleRefresh(key, refresh);
  return { document, navigator, events, tick: () => tick?.(), stop: () => cleanup?.(), cleared: () => cleared };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test("order refresh pauses when hidden/offline and resumes on focus", async () => {
  let calls = 0;
  const app = setup("session", async () => { calls++; });
  app.document.hidden = true;
  app.tick();
  app.document.hidden = false;
  app.navigator.onLine = false;
  app.tick();
  assert.equal(calls, 0);
  app.navigator.onLine = true;
  app.events.get("focus")();
  await flush();
  assert.equal(calls, 1);
  app.stop();
  assert.equal(app.events.size, 0);
  assert.equal(app.cleared(), true);
});

test("refresh requests never overlap and cleanup aborts pending work", async () => {
  let calls = 0, signal, release;
  const app = setup("order-1", async s => { calls++; signal = s; await new Promise(r => { release = r; }); });
  app.tick();
  app.tick();
  app.events.get("online")();
  assert.equal(calls, 1);
  app.stop();
  assert.equal(signal.aborted, true);
  release();
  await flush();
  app.tick();
  assert.equal(calls, 1);
});

test("logged-out sessions do not schedule refresh requests", () => {
  const app = setup("", async () => { assert.fail("unexpected request"); });
  app.tick();
  assert.equal(app.events.size, 0);
});
