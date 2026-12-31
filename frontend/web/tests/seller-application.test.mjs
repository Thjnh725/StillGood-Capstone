import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = { raw: v => v && typeof v === "object" ? v : {}, str: v => String(v ?? "") };
function load(file, imports) {
  const exports = {};
  let source = fs.readFileSync(new URL("../apps/seller/src/features/seller/" + file, import.meta.url), "utf8");
  if (file === "seller-page.tsx") source += "\nexport { SellerPageContent };";
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(compiled, { exports, require: imports });
  return exports;
}

for (const [sellerStatus, storeStatus, title] of [
  ["PENDING", "PENDING", "Hồ sơ đã được gửi thành công"],
  ["APPROVED", "PENDING", "Hồ sơ đã được gửi thành công"],
  ["REJECTED", "PENDING", "Hồ sơ chưa được phê duyệt"],
]) {
  test(`${sellerStatus} seller / ${storeStatus} store shows review screen instead of dashboard`, () => {
    const jsx = (type, props) => typeof type === "function" ? type(props) : { type, props };
    const { SellerApplicationStatus } = load("seller-application-status.tsx", name => {
      if (name === "react") return { useState: value => [value, () => {}] };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      return {};
    });
    const { SellerPageContent } = load("seller-page.tsx", name => {
      if (name === "react") return { useState: value => [value, () => {}] };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "./seller-application-status") return { SellerApplicationStatus };
      if (name.endsWith("marketplace-provider")) return { useMarketplace: () => ({ seller: true, sellerStoresLoaded: true, hasSellerStore: true, session: { role: "Seller" }, profile: { trangThaiXetDuyet: sellerStatus }, sellerStores: [{ status: storeStatus }] }) };
      if (name.endsWith("seller-notifications-context")) return { useSellerNotifications: () => ({}) };
      if (name.endsWith("use-chat-unread")) return { useChatUnread: () => 0 };
      if (name.endsWith("use-complaint-count")) return { useComplaintCount: () => 0 };
      if (name.endsWith("/api")) return api;
      return {};
    });
    const tree = JSON.stringify(SellerPageContent());
    assert.ok(tree.includes(title));
    assert.ok(!tree.includes('"className":"seller-shell"'));
  });
}
const { sellerApplicationComplete } = load("seller-application.ts", () => api);
const complete = () => ({ email: "buyer@test.invalid", sdt: "0912345678", cccd: "012345678901", anhCCCDMatTruoc: "front", anhCCCDMatSau: "back", store: { tenCuaHang: "Shop", diaChi: "Address", maSoThue: "012345678901", hinhAnhGiayPhep: "license", loaiHinhKinhDoanh: "PERSONAL", viDo: 0, kinhDo: 0 } });

test("a complete pending application has all required registration fields", () => {
  assert.equal(sellerApplicationComplete(complete()), true);
});
for (const field of ["email", "sdt", "cccd", "anhCCCDMatTruoc", "anhCCCDMatSau", "store"]) {
  test(`application missing ${field} must resume onboarding`, () => {
    const application = complete();
    delete application[field];
    assert.equal(sellerApplicationComplete(application), false);
  });
}
for (const field of ["tenCuaHang", "diaChi", "maSoThue", "hinhAnhGiayPhep", "loaiHinhKinhDoanh", "viDo", "kinhDo"]) {
  test(`store missing ${field} must resume onboarding`, () => {
    const application = complete();
    delete application.store[field];
    assert.equal(sellerApplicationComplete(application), false);
  });
}
for (const full of [false, true]) {
  test(`Buyer with an existing ${full ? "complete" : "incomplete"} pending store is routed correctly`, async () => {
    const application = complete();
    if (!full) delete application.anhCCCDMatSau;
    let registration, session;
    const mockApi = { ...api, list: v => v, store: v => v,
      request: async path => path === "/api/auth/seller-session" ? { accessToken: "seller-token", role: "Seller", trangThaiXetDuyet: "PENDING" } : path === "/api/stores/mine" ? [{ ...application.store, id: 1 }] : { sellerApplication: application },
      setSession: s => { session = s; } };
    const { useSellerSession } = load("use-seller-session.ts", name => name === "react" ? { useEffect: fn => fn() } : name === "./seller-application" ? { sellerApplicationComplete } : mockApi);
    const noop = () => {};
    useSellerSession({ session: { role: "Buyer" }, setSellerRegistrationNeeded: v => { registration = v; }, setSellerStep: noop, updateSession: noop, setSellerStores: noop, setSellerStore: noop, setSellerStoresToken: noop, setSellerAccessError: noop, setSellerReviewStatus: noop, setSellerReviewReason: noop, setError: noop });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(registration, !full);
    assert.equal(session?.role, full ? "Seller" : undefined);
  });
}

for (const role of ["Buyer", "Seller"]) {
  test(`approved legacy ${role} is not logged out or forced to register missing newer fields`, async () => {
    const sessions = [];
    let registration;
    const mockApi = { ...api, list: v => v, store: v => v,
      request: async path => path === "/api/auth/seller-session"
        ? { accessToken: "seller-token", role: "Seller", trangThaiXetDuyet: "APPROVED" }
        : path === "/api/stores/mine" ? [{ id: 1, trangThaiXetDuyet: "APPROVED" }]
        : { trangThaiXetDuyet: "APPROVED", sellerApplication: { trangThaiXetDuyet: "APPROVED" } },
      setSession: value => sessions.push(value),
    };
    const { useSellerSession } = load("use-seller-session.ts", name => name === "react" ? { useEffect: fn => fn() } : name === "./seller-application" ? { sellerApplicationComplete } : mockApi);
    const noop = () => {};
    useSellerSession({ session: { role, accessToken: "token" }, setSellerRegistrationNeeded: v => { registration = v; }, setSellerStep: noop, updateSession: noop, setSellerStores: noop, setSellerStore: noop, setSellerStoresToken: noop, setSellerAccessError: noop, setSellerReviewStatus: noop, setSellerReviewReason: noop, setError: message => assert.fail(message) });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(!sessions.includes(null));
    assert.notEqual(registration, true);
    if (role === "Buyer") assert.equal(sessions[0].role, "Seller");
  });
}
