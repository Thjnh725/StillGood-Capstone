import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Exercise the real actions with HTTP/state dependencies stubbed; no orders are created.
const apiModule = `export class ApiError extends Error {}
export const cart = body => body.items;
export const request = (...args) => globalThis.__buyNowMocks.request(...args);
export const send = (...args) => globalThis.__buyNowMocks.send(...args);
export const raw = value => value;
export const str = value => String(value ?? "");`;
const moduleUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const source = await readFile(new URL("../features/cart/use-cart-actions.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  .replaceAll('"../../lib/api"', JSON.stringify(moduleUrl(apiModule)))
  .replaceAll('"../../lib/form-data"', JSON.stringify(moduleUrl('export const data = () => ({});')));
const { useCartActions } = await import(moduleUrl(js));

function setup({ session = { role: "Buyer" }, refreshFails = false, available = true } = {}) {
  const state = { cart: [{ lotId: 10, quantity: 5, available: true }, { lotId: 20, quantity: 1, available: false }], deselected: [10], requests: [], error: "", auth: null };
  const updated = [{ lotId: 10, quantity: 2, available }, state.cart[1]];
  globalThis.__buyNowMocks = {
    send: async (...args) => { state.requests.push(args); },
    request: async () => { if (refreshFails) throw new Error("Cart refresh failed"); return { items: updated }; },
  };
  const actions = useCartActions({
    session, seller: false, setAuth: value => { state.auth = value; }, setError: value => { state.error = value; },
    perform: async fn => { try { await fn(); } catch (e) { state.error = e.message; } },
    enrich: async () => ({ lots: [{ id: 10 }] }), cartRows: state.cart,
    setCartRows: value => { state.cart = value; }, setDeselectedLots: value => { state.deselected = value; },
    selectedLots: [], setNotice: () => {}, refreshPrivate: async () => {}, router: { push: () => {} },
  });
  return { state, actions };
}

test("buy now selects the requested lot and excludes unavailable old cart items", async () => {
  const { state, actions } = setup();
  assert.equal(await actions.add({}, 10, 2, { buyNow: true, silent: true }), true);
  assert.deepEqual(state.deselected, [20]);
  assert.deepEqual(state.requests[0], ["/api/cart/items", "PUT", { maLo: 10, soLuong: 2 }]);
  assert.deepEqual(state.cart.filter(line => !state.deselected.includes(line.lotId)).map(line => line.lotId), [10]);
});
test("ordinary add still increments cart quantity without changing selection", async () => {
  const { state, actions } = setup();
  assert.equal(await actions.add({}, 10, 2), true);
  assert.equal(state.requests[0][2].soLuong, 7);
  assert.deepEqual(state.deselected, [10]);
});
test("failed cart refresh cannot report success or permit checkout navigation", async () => {
  const { state, actions } = setup({ refreshFails: true });
  assert.equal(await actions.add({}, 10, 2, { buyNow: true }), false);
  assert.equal(state.error, "Cart refresh failed");
  assert.deepEqual(state.deselected, [10]);
});
test("buy now rejects a selected lot that is no longer available", async () => {
  const { state, actions } = setup({ available: false });
  assert.equal(await actions.add({}, 10, 2, { buyNow: true }), false);
  assert.ok(state.error);
});
test("buy now requires login and does not write a guest cart", async () => {
  const { state, actions } = setup({ session: null });
  assert.equal(await actions.add({}, 10, 2, { buyNow: true }), false);
  assert.equal(state.auth, "login");
  assert.equal(state.requests.length, 0);
});

test("removing the entire quantity deletes the cart line instead of resaving it", async () => {
  const { actions } = setup();
  const calls = [];
  globalThis.__buyNowMocks.request = async (path, options) => {
    calls.push({ path, method: options?.method ?? "GET" });
    return { items: [] };
  };
  await actions.changeCart({ lotId: 10, quantity: 5 }, -5);
  assert.deepEqual(calls, [
    { path: "/api/cart/items/10", method: "DELETE" },
    { path: "/api/cart", method: "GET" },
  ]);
});
