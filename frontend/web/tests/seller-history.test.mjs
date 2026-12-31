import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as routes from "../apps/seller/src/features/seller/seller-history.ts";
import {
  canNavigateBackInHistory,
  normalizeSellerTab,
  parseSellerSearch,
  sameSellerRoute,
  serializeSellerSearch,
} from "../apps/seller/src/features/seller/seller-history.ts";

test("parseSellerSearch and serializeSellerSearch round-trip product lots and nested forms", () => {
  const overview = parseSellerSearch("");
  assert.deepEqual(overview, {
    tab: "overview",
    lotProductId: 0,
    orderId: 0,
    modal: null,
    editingProductId: 0,
    newLotProductId: 0,
  });
  assert.equal(serializeSellerSearch(overview), "");

  const filteredLots = parseSellerSearch("?tab=lots&product=101");
  assert.deepEqual(filteredLots, {
    tab: "lots",
    lotProductId: 101,
    orderId: 0,
    modal: null,
    editingProductId: 0,
    newLotProductId: 0,
  });
  assert.equal(serializeSellerSearch(filteredLots), "?tab=lots&product=101");

  const editFromFilteredLots = parseSellerSearch(
    "?tab=lots&product=101&form=product&productId=101",
  );
  assert.equal(editFromFilteredLots.modal, "product");
  assert.equal(editFromFilteredLots.editingProductId, 101);
  assert.equal(editFromFilteredLots.lotProductId, 101);
  assert.equal(
    serializeSellerSearch(editFromFilteredLots),
    "?tab=lots&product=101&form=product&productId=101",
  );
});

test("parseSellerSearch ignores invalid params and normalizes legacy revenue tab", () => {
  assert.equal(normalizeSellerTab("revenue"), "finance");
  assert.equal(normalizeSellerTab("unknown-tab"), "overview");

  const sanitized = parseSellerSearch(
    "?tab=products&product=99&order=12&form=bogus&productId=-5",
  );
  assert.deepEqual(sanitized, {
    tab: "products",
    lotProductId: 0,
    orderId: 0,
    modal: null,
    editingProductId: 0,
    newLotProductId: 0,
  });
});

test("sameSellerRoute and canNavigateBackInHistory behave accurately", () => {
  const a = parseSellerSearch("?tab=lots&product=101");
  const b = parseSellerSearch("?tab=lots&product=101");
  const c = parseSellerSearch("?tab=products");
  assert.equal(sameSellerRoute(a, b), true);
  assert.equal(sameSellerRoute(a, c), false);

  assert.equal(canNavigateBackInHistory(null), false);
  assert.equal(canNavigateBackInHistory({}), false);
  assert.equal(canNavigateBackInHistory({ __sgDepth: 0 }), false);
  assert.equal(canNavigateBackInHistory({ __sgDepth: 1 }), true);
  assert.equal(canNavigateBackInHistory({ __sgDepth: 3 }), true);
});

test("browser Back cannot be undone by a pending effect from the product-lots page", () => {
  const refs = [], effects = [], listeners = {}, pushes = [];
  let refIndex = 0;
  const window = {
    location: { search: "?tab=products", pathname: "/", hash: "", href: "http://localhost:5174/?tab=products" },
    history: {
      state: {},
      replaceState(state) { this.state = state; },
      pushState(state, _, url) { this.state = state; pushes.push(url); },
    },
    addEventListener(name, fn) { listeners[name] = fn; },
    removeEventListener() {},
  };
  const exports = {};
  const source = fs.readFileSync(new URL("../apps/seller/src/features/seller/use-seller-history.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(compiled, { exports, window, require(name) {
    if (name === "react") return {
      useRef(value) { const i = refIndex++; return refs[i] ??= { current: value }; },
      useMemo: fn => fn(), useCallback: fn => fn, useEffect: fn => effects.push(fn),
    };
    if (name === "./seller-history") return routes;
    if (name.endsWith("/api")) return { num: v => Number(v) || 0, raw: v => v ?? {} };
    return {};
  } });
  const noop = () => {};
  const product = { maSanPham: 45, maCuaHang: 1 };
  function render(tab, filter) {
    refIndex = 0; effects.length = 0;
    exports.useSellerHistory({ sellerTab: tab, sellerProducts: [product], lotProductFilter: filter, sellerStore: 1, modal: null,
      setSellerTab: noop, setModal: noop, setEditingProductId: noop, setNewLotProductId: noop,
      applyLotProductFilter: noop, setPendingLotProductId: noop, applyOrderDetail: noop, setPendingOrderId: noop });
  }
  render("products", null);
  effects[3](); // subscribe to Back/Forward
  effects[4]();
  render("lots", product);
  const stalePushEffect = effects[4];
  listeners.popstate(); // Back reaches products before the lots effect flushes
  stalePushEffect();
  assert.equal(pushes.length, 0);
  render("products", null);
  effects[4]();
  render("orders", null);
  effects[4]();
  assert.deepEqual(pushes, ["/?tab=orders"]);
});
