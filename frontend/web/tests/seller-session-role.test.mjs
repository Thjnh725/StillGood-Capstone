import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function lifecycle({ cached = null, refresh = async () => null } = {}) {
  const updates = [], clears = [], errors = [], listeners = new Map();
  let effect, current = cached;
  const exports = {};
  const source = fs.readFileSync(new URL("../apps/seller/src/features/auth/use-session-lifecycle.ts", import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, window: {
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: name => listeners.delete(name),
  }, require(name) {
    if (name === "react") return { useEffect: callback => { effect = callback; } };
    return {
      restoreSession: () => current,
      restoreSessionAsync: refresh,
      setSession(value) { current = value; clears.push(value); listeners.get("stillgood:session-updated")?.(); },
    };
  } });
  exports.useSessionLifecycle({ updateSession: value => updates.push(value),
    setOrders() {}, setProfile() {}, setError: value => errors.push(value) });
  const cleanup = effect();
  return { updates, clears, errors, cleanup, sync(value) { current = value; listeners.get("stillgood:session-updated")?.(); } };
}

for (const role of ["Admin", "Staff"]) {
  test(`seller rejects cached ${role} sessions without a logout request or refresh loop`, () => {
    const h = lifecycle({ cached: { role, accessToken: "cached" } });
    assert.ok(h.updates.every(value => value === null));
    assert.equal(h.clears.length, 1);
    assert.equal(h.errors.length, 0);
  });
  test(`seller rejects ${role} sessions restored from the shared refresh cookie`, async () => {
    const h = lifecycle({ refresh: async () => ({ role, accessToken: "refreshed" }) });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(h.updates.every(value => value === null));
    assert.equal(h.clears.length, 1);
  });
}

for (const role of ["Buyer", "Seller"]) {
  test(`seller preserves ${role} sessions for onboarding and store access`, () => {
    const session = { role, accessToken: "allowed" };
    const h = lifecycle({ cached: session });
    assert.equal(h.updates[0], session);
    assert.equal(h.clears.length, 0);
  });
}

test("a late failed silent refresh cannot erase a newly signed-in seller", async () => {
  let resolveRefresh;
  const h = lifecycle({ refresh: () => new Promise(resolve => { resolveRefresh = resolve; }) });
  const session = { role: "Seller", accessToken: "new-login" };
  h.sync(session);
  resolveRefresh(null);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.updates.at(-1), session);
  assert.equal(h.clears.length, 0);
});

test("an unmounted seller app ignores a late restored admin session", async () => {
  let resolveRefresh;
  const h = lifecycle({ refresh: () => new Promise(resolve => { resolveRefresh = resolve; }) });
  h.cleanup(); resolveRefresh({ role: "Admin" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.updates.length, 0);
  assert.equal(h.clears.length, 0);
});
