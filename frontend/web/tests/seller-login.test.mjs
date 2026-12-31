import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { ApiError } from "../lib/api.ts";
import { normalizeUsername } from "../packages/shared/credentials.ts";

function loginHook(send) {
  const exports = {}, sessions = [];
  const source = fs.readFileSync(new URL("../apps/seller/src/features/auth/use-auth-actions.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(compiled, { exports, FormData: class { get() { return null; } }, require(name) {
    if (name.endsWith("/credentials")) return { normalizeUsername };
    if (name.endsWith("/form-data")) return { data: () => ({ username: " buyer1 ", password: " secret123 " }) };
    if (name.endsWith("/api")) return { ApiError, raw: v => v, str: v => String(v ?? ""), send, setSession: s => sessions.push(s) };
    return {};
  } });
  const noop = () => {};
  const actions = exports.useAuthActions({ auth: "login", perform: fn => fn(), setAuth: noop, setNotice: noop, updateSession: noop, setError: noop });
  return { login: () => actions.login({ currentTarget: {} }), sessions };
}

test("first-time buyer reaches seller profile check with a Buyer session", async () => {
  const calls = [];
  const { login, sessions } = loginHook(async (url, method, body) => {
    calls.push(url);
    assert.equal(method, "POST");
    assert.equal(body.username, "buyer1");
    assert.equal(body.password, " secret123 ");
    return { accessToken: "buyer-token", role: "Buyer", fullName: "Buyer", expiresAt: "future" };
  });
  await login();
  assert.deepEqual(calls, ["/api/auth/login?role=buyer"]);
  assert.equal(sessions[0].role, "Buyer");
});

test("Seller-only accounts can still sign in after Buyer credentials return 401", async () => {
  const calls = [];
  const { login, sessions } = loginHook(async url => {
    calls.push(url);
    if (calls.length === 1) throw new ApiError("Invalid credentials", 401);
    return { accessToken: "seller-token", role: "Seller" };
  });
  await login();
  assert.deepEqual(calls, ["/api/auth/login?role=buyer", "/api/auth/login?role=seller"]);
  assert.equal(sessions[0].role, "Seller");
});

test("invalid credentials do not create a session", async () => {
  const { login, sessions } = loginHook(async () => { throw new ApiError("Sai mật khẩu", 401); });
  await assert.rejects(login(), /Sai mật khẩu/);
  assert.equal(sessions.length, 0);
});

for (const error of [new ApiError("Unavailable", 503), new Error("Network failure")]) {
  test(`does not try another role for ${error.message}`, async () => {
    let calls = 0;
    const { login, sessions } = loginHook(async () => { calls++; throw error; });
    await assert.rejects(login(), e => e === error);
    assert.equal(calls, 1);
    assert.equal(sessions.length, 0);
  });
}
