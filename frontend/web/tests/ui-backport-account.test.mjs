import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSharedUi } from "./helpers/load-shared-ui.mjs";
globalThis.__accountPaginatedList = loadSharedUi("paginated-list").PaginatedList;

const moduleUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
async function component(path, imports = {}) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  let js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText.replace(/import "\.\/account\.css";/g, "");
  for (const name of ["react", "react/jsx-runtime", "lucide-react"]) imports[name] = import.meta.resolve(name);
  for (const [name, url] of Object.entries(imports)) js = js.replaceAll(JSON.stringify(name), JSON.stringify(url));
  return import(moduleUrl(js));
}

const { Field } = await component("../components/ui/field.tsx");
const fieldModule = await readFile(new URL("../components/ui/field.tsx", import.meta.url), "utf8");
const fieldJs = ts.transpileModule(fieldModule, { compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
  .replaceAll('"react"', JSON.stringify(import.meta.resolve("react")))
  .replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve("react/jsx-runtime")))
  .replaceAll('"lucide-react"', JSON.stringify(import.meta.resolve("lucide-react")));
const { AccountPage } = await component("../features/account/account-page.tsx", {
  "../../packages/shared/paginated-list": moduleUrl("export const PaginatedList = globalThis.__accountPaginatedList;"),
  "next/link": moduleUrl(`import React from ${JSON.stringify(import.meta.resolve("react"))}; export default function Link(props) { return React.createElement('a', props); }`),
  "../../components/ui/field": moduleUrl(fieldJs),
  "../../lib/api": new URL("../lib/api.ts", import.meta.url).href,
  "../../lib/form-data": new URL("../lib/form-data.ts", import.meta.url).href,
  "../../lib/validation": new URL("../lib/validation.ts", import.meta.url).href,
  "../auth/auth-gate": moduleUrl("export const AuthGate = () => null;"),
  "../shared/marketplace-provider": moduleUrl("export const useMarketplace = () => globalThis.__uiBackportAccount;"),
  "../wallet/use-wallet-balance": moduleUrl("export const useWalletBalance = () => ({ balance: 250000 });"),
});

test("new account layout keeps V2 wallet navigation and existing address data/actions", () => {
  globalThis.__uiBackportAccount = {
    session: { fullName: "Nguyễn An", role: "Buyer" },
    profile: { id: 1, hoVaTen: "Nguyễn An", email: "buyer@example.test", sdt: "0912345678" },
    addresses: [{ maDiaChi: 2, tenNguoiNhan: "Nguyễn An", sdt: "0912345678", diaChi: "123 Nguyễn Huệ", macDinh: true }],
  };
  try {
    const html = renderToStaticMarkup(React.createElement(AccountPage));
    assert.match(html, /account-page/);
    assert.match(html, /href="\/vi-stillgood"/);
    assert.match(html, /250\.000 đ/);
    assert.match(html, /123 Nguyễn Huệ/);
    assert.match(html, /Thêm địa chỉ/);
    assert.match(html, /name="fullName"[^>]*value="Nguyễn An"/);
    assert.doesNotMatch(html, /account-wallet|payos|sepay/i);
  } finally { delete globalThis.__uiBackportAccount; }
});

test("shared field preserves caller error association, optional label and editable legacy defaults", () => {
  const html = renderToStaticMarkup(React.createElement(Field, {
    id: "profile-phone", label: "Số điện thoại", name: "phoneNumber", value: "0912345678",
    required: false, error: "Số điện thoại chưa hợp lệ.",
  }));
  assert.match(html, /Không bắt buộc/);
  assert.match(html, /aria-describedby="profile-phone-error"/);
  assert.match(html, /id="profile-phone-error"[^>]*role="alert"/);
  assert.match(html, /value="0912345678"/);
  assert.doesNotMatch(html, /readonly/i);
});
