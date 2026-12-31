import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

for (const path of ["apps/seller/src/features/seller/seller-onboarding.tsx", "features/seller/seller-onboarding.tsx"]) {
  function mount(error = "") {
    const source = fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const effects = [], updates = [], requests = [];
    let state = 0, timer;
    const exports = {};
    vm.runInNewContext(compiled, { exports, AbortController, window: {
      setTimeout(fn, delay) { assert.equal(delay, 20000); timer = fn; return 1; }, clearTimeout() {},
    }, require(name) {
      if (name === "react") return {
        useState(initial) { const index = state++; return [index === 1 ? error : initial, value => updates.push([index, value])]; },
        useEffect(fn) { effects.push(fn); },
      };
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }) };
      if (name.endsWith("marketplace-provider")) return { useMarketplace: () => ({ session: { accessToken: "fixture" } }) };
      if (name.endsWith("/api")) return { request: (url, options) => { requests.push([url, options]); return new Promise(() => {}); } };
      if (name.endsWith("application-load-state")) return { ApplicationLoadState() {} };
      if (name.endsWith("session-identity")) return { sessionIdentity: session => session.accessToken };
      return {};
    } });
    const element = exports.SellerOnboarding();
    return { effects, updates, requests, element, timeout: () => timer() };
  }

  test(`${path}: slow loading becomes retryable and cancels the request`, () => {
    const view = mount();
    const cleanup = view.effects[0]();
    assert.equal(view.requests[0][0], "/api/profile");
    view.timeout();
    assert.equal(view.requests[0][1].signal.aborted, true);
    assert.match(view.updates.find(([index]) => index === 1)[1], /Kết nối đang chậm/);
    cleanup();
  });

  test(`${path}: unmount prevents late timeout updates and retry resets the error`, () => {
    const view = mount();
    const cleanup = view.effects[0]();
    cleanup(); view.timeout();
    assert.deepEqual(view.updates, []);
    const failed = mount("Network error");
    failed.element.props.onRetry();
    assert.equal(failed.updates[0][1], "");
    assert.equal(failed.updates[1][1](0), 1);
  });
}
