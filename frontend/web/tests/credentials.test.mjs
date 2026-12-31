import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { normalizeUsername, registrationUsernameError } from "../packages/shared/credentials.ts";

test("username normalization preserves case and rejects internal whitespace", () => {
  assert.equal(normalizeUsername("  nguyenvana  "), "nguyenvana");
  assert.equal(normalizeUsername("  NguyenVanA  "), "NguyenVanA");
  assert.equal(registrationUsernameError("  nguyenvana  "), null);
  for (const username of ["nguyen van a", "nguyen\tvan", "nguyen\u00a0van"]) {
    assert.equal(registrationUsernameError(username), "Tên tài khoản không được chứa khoảng trắng.");
  }
});

// Execute each actual hook with its network boundary mocked. No React renderer,
// credentials, server, database mutation or external network is needed.
for (const file of ["features/auth/use-auth-actions.ts", "apps/seller/src/features/auth/use-auth-actions.ts"]) {
  function hook(fields, auth) {
    const calls = [];
    const exports = {};
    const source = fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const api = { FieldError: class extends Error { constructor(fields) { super(Object.values(fields)[0]); this.fields = fields; } }, str: (v) => String(v ?? ""), raw: (v) => v, setSession() {}, async send(...args) { calls.push(args); return { accessToken: "test-token" }; } };
    vm.runInNewContext(compiled, { exports, TextEncoder, FormData: class { get() { return null; } }, require(name) {
      if (name.endsWith("/credentials")) return { normalizeUsername, registrationUsernameError };
      if (name.endsWith("/form-data")) return { data: () => fields };
      if (name.endsWith("/api")) return api;
      return {};
    } });
    const noop = () => {};
    const actions = exports.useAuthActions({ auth, perform: (fn) => fn(), setAuth: noop, setNotice: noop, updateSession: noop, setSellerRegistrationNeeded: noop, setSellerStep: noop, setError: noop, setFieldErrors: noop });
    return { actions, calls };
  }
  for (const password of ["abc12345", "abc12345 ", " abc12345", "abc 12345", "        "]) {
    test(file + " login preserves password bytes " + JSON.stringify(password), async () => {
      const { actions, calls } = hook({ username: "  nguyenvana  ", password }, "login");
      await actions.login({ currentTarget: {} });
      assert.equal(calls[0][2].username, "nguyenvana");
      assert.equal(calls[0][2].password, password);
    });
    test(file + " registration preserves password bytes " + JSON.stringify(password), async () => {
      const { actions, calls } = hook({ username: "  nguyenvana  ", password, confirmPassword: password, fullName: "Test User", email: "test@example.com", phoneNumber: "0912345678" }, "register");
      await actions.login({ currentTarget: { reset() {} } });
      assert.equal(calls[0][2].username, "nguyenvana");
      assert.equal(calls[0][2].password, password);
    });
  }
  test(file + " rejects confirmation differing only in whitespace", async () => {
    const { actions, calls } = hook({ username: "nguyenvana", password: "abc12345", confirmPassword: "abc12345 ", fullName: "Test User", email: "test@example.com", phoneNumber: "0912345678" }, "register");
    await assert.rejects(actions.login({ currentTarget: {} }), /khớp/);
    assert.equal(calls.length, 0);
  });
  test(file + " rejects internal username spaces before sending", async () => {
    const { actions, calls } = hook({ username: "nguyen van a", password: "abc12345", confirmPassword: "abc12345", fullName: "Test User", email: "test@example.com", phoneNumber: "0912345678" }, "register");
    await assert.rejects(actions.login({ currentTarget: {} }), (error) => { assert.equal(error.fields.username, registrationUsernameError("nguyen van a")); return true; });
    assert.equal(calls.length, 0);
  });
}

function loadUi(file, fields) {
  const calls = [], errors = [], exports = {};
  const source = fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 } }).outputText;
  const noop = () => {};
  const api = { str: (v) => String(v ?? ""), raw: (v) => v, setSession: noop, FieldError: class extends Error {}, async send(...args) { calls.push(args); return { accessToken: "test-token", role: "Admin" }; } };
  vm.runInNewContext(compiled, { exports, TextEncoder, FormData: class { getAll() { return []; } get(key) { return fields[key] ?? null; } }, require(name) {
    if (name === "react") return { useState: (value) => [value, (error) => errors.push(error)] };
    if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (name.endsWith("/credentials")) return { normalizeUsername, registrationUsernameError };
    if (name.endsWith("/form-data")) return { data: () => fields };
    if (name.endsWith("/api")) return api;
    return {};
  } });
  return { exports, calls, errors, noop };
}
function findSubmit(node) {
  if (!node || typeof node !== "object") return null;
  if (node.props?.onSubmit) return node.props.onSubmit;
  return [node.props?.children].flat().map(findSubmit).find(Boolean);
}
for (const password of ["abc12345", "abc12345 ", " abc12345", "abc 12345", "        "]) {
  test("Admin login preserves exact password " + JSON.stringify(password), async () => {
    const loaded = loadUi("apps/admin/src/features/staff-login-form.tsx", { username: "  AdminUser  ", password });
    const tree = loaded.exports.StaffLoginForm({ onLogin: loaded.noop });
    await findSubmit(tree)({ preventDefault() {}, currentTarget: {} });
    assert.equal(loaded.calls[0][2].username, "AdminUser");
    assert.equal(loaded.calls[0][2].password, password);
  });
  test("password recovery preserves exact password " + JSON.stringify(password), async () => {
    const loaded = loadUi("features/auth/password-recovery.tsx", { email: "test@example.com", phoneNumber: "0912345678", password, confirmPassword: password });
    await findSubmit(loaded.exports.PasswordRecovery({ onLogin: loaded.noop }))({ preventDefault() {}, currentTarget: {} });
    assert.equal(loaded.calls[0][2].password, password);
  });
  for (const file of ["features/shared/use-edit-actions.ts", "apps/seller/src/features/shared/use-edit-actions.ts"]) {
    test(file + " preserves changed password " + JSON.stringify(password), async () => {
      const loaded = loadUi(file, { oldPassword: " oldpassword ", newPassword: password, confirmPassword: password });
      const actions = loaded.exports.useEditActions({ modal: "password", perform: (fn) => fn(), refreshPrivate: loaded.noop, setModal: loaded.noop, setNotice: loaded.noop });
      await actions.saveModal({ currentTarget: {} });
      assert.equal(loaded.calls[0][2].currentPassword, " oldpassword ");
      assert.equal(loaded.calls[0][2].newPassword, password);
    });
  }
}
test("password recovery rejects confirmation changed by whitespace", async () => {
  const loaded = loadUi("features/auth/password-recovery.tsx", { password: "abc12345", confirmPassword: "abc12345 " });
  await findSubmit(loaded.exports.PasswordRecovery({ onLogin: loaded.noop }))({ preventDefault() {}, currentTarget: {} });
  assert.equal(loaded.calls.length, 0);
  assert.ok(loaded.errors.some((error) => typeof error === "string" && error.includes("khớp")));
});
