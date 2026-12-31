import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSharedUi } from "./helpers/load-shared-ui.mjs";
import "./helpers/register-ts-resolve.mjs";
const api = await import("../apps/seller/src/lib/api.ts");
const expiryDisplay = await import('../lib/lot-expiry-display.ts');
const list = await import("../apps/seller/src/features/seller/lot-list.ts");
const expiry = await import("../apps/seller/src/features/seller/lot-expiry.ts");
const price =
  await import("../apps/seller/src/features/seller/lot-price-action.ts");
const notificationUtils =
  await import("../apps/seller/src/features/notifications/notification-utils.ts");

function component(path, imports) {
  const source = fs.readFileSync(
    new URL(`../apps/seller/src/${path}`, import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === "react/jsx-runtime") return jsx;
      if (!(name in imports)) throw new Error(`Unexpected import ${name}`);
      return imports[name];
    },
    console,
    Date,
    Number,
    String,
    Set,
    Map,
  });
  return exports;
}
const now = Date.parse("2026-11-13T05:00:00Z");
const product = {
  maSanPham: 1,
  maCuaHang: 10,
  tenSanPham: "Test product",
  donViTinh: "gói",
};
const liveLot = {
  maLo: 1,
  maSanPham: 1,
  maLoCuaNguoiBan: "LOT-01",
  trangThai: "ACTIVE",
  hanSuDung: "2026-11-15T16:59:59Z",
  soLuongTon: 5,
  price: { giaBan: 15000 },
  tuDongDieuChinhGia: true,
};
function lotsHtml({
  selected = [],
  rows = [liveLot],
  error = "",
  loading = false,
  focusId = 0,
  effects = [],
  calls = [],
  fetcher = api.request,
} = {}) {
  let state = 0;
  const context = {
    lots: rows,
    sellerProducts: [product],
    sellerStore: 10,
    busy: false,
    error: "",
    lotsLoading: loading,
    lotsError: error,
    lotFocusId: focusId,
    lotExpiryFilter: "all",
  };
  const noop = () => {};
  for (const key of [
    "setLotFocusId",
    "setLotExpiryFilter",
    "setLotProductFilter",
    "setSellerStore",
  ])
    context[key] = value => calls.push([key, value]);
  const { SellerLotsPanel } = component(
    "features/seller/seller-lots-panel.tsx",
    {
      react: {
        useState: (initial) => {
          const index = state++;
          return [
            index === 1
              ? selected
              : typeof initial === "function"
                ? initial()
                : initial,
            noop,
          ];
        },
        useEffect: effect => effects.push(effect),
      },
      "./lot-price-dialog": { LotPriceDialog: () => null },
      "../../../../../lib/lot-expiry-display": expiryDisplay,
      "./lot-list": list,
      "./lot-expiry": expiry,
      "./lot-price-action": price,
      "./use-lot-clock": { useLotClock: () => now },
      "lucide-react": new Proxy(
        {},
        { get: () => () => React.createElement("svg") },
      ),
      "../../components/ui/empty": {
        Empty: ({ title }) => React.createElement("p", null, title),
      },
      "../../components/ui/photo": {
        Photo: ({ alt }) => React.createElement("span", null, alt),
      },
      "../../components/ui/status": {
        Status: ({ value }) => React.createElement("span", null, value),
      },
      "../../components/ui/pagination": loadSharedUi("pagination"),
      "../../components/ui/searchable-select": {
        SearchableSelect: ({ options, value, onChange, placeholder }) => React.createElement("select", {
          value, onChange: event => onChange(event.target.value), "aria-label": placeholder,
        }, options.map(option => React.createElement("option", { key: option.value, value: option.value }, option.label))),
      },
      "../../lib/api": { ...api, request: fetcher },
      "../shared/marketplace-provider": { useMarketplace: () => context },
    },
  );
  return renderToStaticMarkup(React.createElement(SellerLotsPanel));
}

test("rendered lot UI deduplicates and separates stock, business state and deadline", () => {
  const past = {
    ...liveLot,
    maLo: 2,
    hanSuDung: "2026-11-12T00:00:00Z",
    trangThai: "PAUSED",
  };
  const empty = { ...liveLot, maLo: 3, soLuongTon: 0, trangThai: "SOLD_OUT" };
  const html = lotsHtml({ rows: [liveLot, liveLot, past, empty] });
  assert.equal((html.match(/data-lot-id=/g) || []).length, 3);
  assert.match(html, /Đã hết hạn/);
  assert.match(html, /Hết hàng/);
  assert.match(html, /PAUSED/);
  assert.match(html, /Trạng thái ghi nhận/);
  assert.match(html, /Tìm sản phẩm, SKU, mã lô/);
  assert.match(html, /Hết hạn hôm nay/);
  assert.match(html, /Trên 14 ngày/);
  assert.match(html, /Chỉnh giá lô #2[^>]*disabled/);
});

test("bulk actions appear only with selected eligible lots; partial-load errors hide unsafe rows", () => {
  assert.doesNotMatch(lotsHtml(), /Đã chọn/);
  const selected = lotsHtml({ selected: [1] });
  assert.match(selected, /Đã chọn 1 lô trên trang này/);
  assert.match(selected, /Bật giá tự động/);
  assert.match(selected, /Tắt giá tự động/);
  const failed = lotsHtml({ error: "Incomplete inventory" });
  assert.doesNotMatch(failed, /data-lot-id=/);
  assert.match(failed, /Incomplete inventory/);
  assert.doesNotMatch(lotsHtml({ loading: true }), /data-lot-id=/);
});

test("direct-lot effect selects the owning store, clears obstructing filters and ignores stale responses", async () => {
  const effects = [], calls = [];
  lotsHtml({ focusId: 87, effects, calls, fetcher: async path => {
    assert.equal(path, "/api/lots/87/location");
    return { maLo: 87, maSanPham: 3, maCuaHang: 20 };
  } });
  effects[0]();
  await new Promise(setImmediate);
  assert.ok(calls.some(([name, value]) => name === "setSellerStore" && value === 20));
  assert.ok(calls.some(([name, value]) => name === "setLotProductFilter" && value === null));
  assert.ok(calls.some(([name, value]) => name === "setLotExpiryFilter" && value === "all"));
  const staleEffects = [], staleCalls = [];
  let resolve;
  lotsHtml({ focusId: 99, effects: staleEffects, calls: staleCalls, fetcher: () => new Promise(done => { resolve = done; }) });
  const cleanup = staleEffects[0]();
  cleanup();
  resolve({ maLo: 99, maCuaHang: 30 });
  await new Promise(setImmediate);
  assert.deepEqual(staleCalls, []);
});

function notificationActions(markRead = true) {
  const calls = [];
  const context = {};
  for (const name of [
    "setNotice",
    "setSellerTab",
    "setOrderDetail",
    "setModal",
    "viewOrder",
    "setLotFocusId",
    "setLotExpiryFilter",
    "setLotProductFilter",
  ])
    context[name] = (value) => {
      calls.push([name, value]);
    };
  const { SellerNotificationsProvider } = component(
    "features/notifications/seller-notifications-context.tsx",
    {
      react: {
        createContext: () => ({ Provider: "provider" }),
        useContext: () => null,
      },
      "../../lib/api": api,
      "../shared/marketplace-provider": { useMarketplace: () => context },
      "./use-notifications": {
        useNotifications: () => ({ markRead: async () => markRead }),
      },
      "./notification-utils": notificationUtils,
      "./notification-chime": { playChime() {} },
      "../feedback/complaint-focus": {
        focusComplaint: (id) => calls.push(["focusComplaint", id]),
      },
    },
  );
  return {
    calls,
    actions: SellerNotificationsProvider({ children: null }).props.value,
  };
}

test("actual notification handler targets exact lot and retains expiry-related order routes", async () => {
  const { actions, calls } = notificationActions();
  await actions.openItem(
    notificationUtils.parseNotification({
      maThongBao: 1,
      loai: "HAN_SU_DUNG_URGENT",
      duLieu: { maLo: 87 },
    }),
  );
  assert.ok(
    calls.some(([name, value]) => name === "setLotFocusId" && value === 87),
  );
  assert.ok(
    calls.some(([name, value]) => name === "setSellerTab" && value === "lots"),
  );
  calls.length = 0;
  await actions.openItem(
    notificationUtils.parseNotification({
      maThongBao: 2,
      loai: "DON_HET_HAN_CAN_XU_LY",
      duLieu: { maDonHang: 99 },
    }),
  );
  assert.ok(
    calls.some(([name, value]) => name === "viewOrder" && value === 99),
  );
  assert.ok(!calls.some(([name]) => name === "setLotFocusId"));
  calls.length = 0;
  await actions.openItem(
    notificationUtils.parseNotification({
      maThongBao: 3,
      loai: "HAN_SU_DUNG_LIGHT",
      duLieu: {},
    }),
  );
  assert.ok(
    calls.some(
      ([name, value]) => name === "setLotExpiryFilter" && value === "near",
    ),
  );
  const blocked = notificationActions(false);
  assert.equal(
    await blocked.actions.openItem(
      notificationUtils.parseNotification({
        maThongBao: 4,
        loai: "HAN_SU_DUNG_LIGHT",
        duLieu: { maLo: 87 },
      }),
    ),
    false,
  );
  assert.deepEqual(blocked.calls, []);
});
