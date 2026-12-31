import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function wizard() {
  const source = fs.readFileSync(new URL("../apps/seller/src/features/seller/seller-onboarding.tsx", import.meta.url), "utf8")
    .replace("function SellerOnboardingForm(", "export function SellerOnboardingForm(");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const state = [], effectState = [], storage = new Map(), listeners = {};
  const entries = [{}]; let cursor = 0, index = 0, pending = [], step = 0, valid = true;
  const history = {
    get state() { return entries[cursor]; },
    replaceState(value) { entries[cursor] = value; },
    pushState(value) { entries.splice(cursor + 1); entries.push(value); cursor++; },
    back() { if (cursor) { cursor--; listeners.popstate?.({ state: entries[cursor] }); } },
  };
  const ctx = { session: { accessToken: "fixture", role: "Buyer" }, profile: {}, fieldErrors: {}, busy: false,
    get sellerStep() { return step; }, setSellerStep(value) { step = typeof value === "function" ? value(step) : value; },
    advanceSellerStep() { if (valid) step++; },
  };
  const exports = {};
  vm.runInNewContext(code, { exports, window: { history, location: { href: "http://test/" }, addEventListener(name, fn) { listeners[name] = fn; }, removeEventListener() {} },
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    require(name) {
      if (name === "react") return {
        useState(initial) { const i = index++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
          return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }]; },
        useEffect(fn, deps) { const i = index++; if (!effectState[i] || deps.some((v, j) => v !== effectState[i][j])) { effectState[i] = deps; pending.push(fn); } },
      };
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name.endsWith("marketplace-provider")) return { useMarketplace: () => ctx };
      if (name.endsWith("session-identity")) return { sessionIdentity: () => "Buyer:125" };
      if (name.endsWith("/api")) return { raw: value => value || {}, str: value => String(value ?? ""), label: {} };
      return {};
    }, console, Map });
  function render() { index = 0; pending = []; const tree = exports.SellerOnboardingForm({ application: {} }); for (const effect of pending) effect(); return tree; }
  function nodes(tree) { return !tree || typeof tree !== "object" ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)]; }
  function find(tree, predicate) { return nodes(tree).find(n => predicate(n.props || {})); }
  return { render, find, history, entries, storage, ctx, setValid: value => { valid = value; }, get step() { return step; } };
}

test("shop fields and selected address survive Next, browser Back and the previous-step button", () => {
  const view = wizard(); let tree = view.render();
  view.find(tree, p => p.name === "tenCuaHang").props.onChange({ target: { value: "Tiệm An Nhiên" } });
  view.find(tree, p => p.name === "moTa").props.onChange({ target: { value: "Đồ khô" } });
  const address = view.find(tree, p => typeof p.onProvinceChange === "function");
  address.props.onProvinceChange("79"); address.props.onWardChange("26734"); address.props.onDetailChange("128 Nguyễn Văn Đậu");
  tree = view.render();
  view.find(tree, p => p.onClick && p.children?.[0] === "Tiếp theo ").props.onClick({ preventDefault() {}, currentTarget: { form: {} } });
  tree = view.render(); assert.equal(view.step, 1);
  view.history.back(); tree = view.render(); assert.equal(view.step, 0);
  assert.equal(view.find(tree, p => p.name === "tenCuaHang").props.value, "Tiệm An Nhiên");
  assert.equal(view.find(tree, p => p.name === "moTa").props.value, "Đồ khô");
  const restored = view.find(tree, p => typeof p.onProvinceChange === "function").props;
  assert.equal(restored.provinceCode, "79"); assert.equal(restored.wardCode, "26734"); assert.equal(restored.detail, "128 Nguyễn Văn Đậu");
  view.ctx.setSellerStep(1); tree = view.render();
  view.find(tree, p => typeof p.children === "string" && p.children.trim() === "Quay lại").props.onClick();
  tree = view.render(); assert.equal(view.step, 0);
  assert.equal(view.find(tree, p => p.name === "tenCuaHang").props.value, "Tiệm An Nhiên");
});

test("failed step validation does not add a misleading browser-history entry", () => {
  const view = wizard(); const tree = view.render(); view.setValid(false);
  const before = view.entries.length;
  view.find(tree, p => p.onClick && p.children?.[0] === "Tiếp theo ").props.onClick({ preventDefault() {}, currentTarget: { form: {} } });
  view.render(); assert.equal(view.step, 0); assert.equal(view.entries.length, before);
});
