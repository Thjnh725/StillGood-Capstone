import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

for (const [file, sellerStep] of [["apps/seller/src/features/auth/use-auth-actions.ts", 2], ["features/auth/use-auth-actions.ts", 3]]) {
  function setup(submitter, consent, fullName = "Trần Ngọc Anh") {
    const exports = {}, calls = [], bodies = {};
    let errors;
    const fields = new Map(Object.entries({
      fullName, tenCuaHang: "Test shop", businessAddress: "Test address", existingBusinessAddress: "Test address",
      viDo: "10", kinhDo: "106", citizenId: "012345678901", existingFrontImage: "front", existingBackImage: "back",
      existingLicenseImage: "license", email: "test@example.com", phoneNumber: "0912345678", taxCode: "012345678901",
      ...(consent ? { sellerConsent: "on" } : {}),
    }));
    const source = fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    vm.runInNewContext(compiled, { exports, File, FormData: class { get(key) { return fields.get(key) ?? null; } entries() { return fields.entries(); } }, require(name) {
      if (name.endsWith("/api")) return {
        str: v => String(v ?? ""), raw: v => v, list: v => v, setSession() {},
        async send(url, method, body) { calls.push(url); bodies[url] = body; return { accessToken: "seller", role: "Seller" }; },
        async request(url) { calls.push(url); return []; },
      };
      return {};
    } });
    const noop = () => {};
    const { registerSeller } = exports.useAuthActions({ sellerStep, session: { role: "Buyer" }, perform: fn => fn(), setFieldErrors: value => { errors = value; }, setSellerRegistrationNeeded: noop, setSellerStep: noop, setNotice: noop, updateSession: noop });
    return { run: () => registerSeller({ preventDefault: noop, currentTarget: {}, nativeEvent: { submitter: submitter ? { getAttribute: () => submitter } : null } }), calls, bodies, errors: () => errors };
  }
  for (const submitter of [null, "next-step"]) {
    test(`${file}: entering final step cannot submit (${submitter})`, async () => {
      const state = setup(submitter, true);
      await state.run();
      assert.equal(state.calls.length, 0);
    });
  }
  test(`${file}: explicit finish requires consent before any API call`, async () => {
    const state = setup("sellerSubmit", false);
    await state.run();
    assert.equal(state.calls.length, 0);
    assert.ok(state.errors().sellerConsent);
  });
  test(`${file}: explicit finish with valid information submits application and store`, async () => {
    const state = setup("sellerSubmit", true);
    await state.run();
    assert.deepEqual(state.calls, ["/api/auth/register/seller", "/api/stores/mine", "/api/stores"]);
    assert.equal(state.bodies["/api/auth/register/seller"].fullName, "Trần Ngọc Anh");
  });
  test(`${file}: empty legal name blocks submission instead of using the buyer nickname`, async () => {
    const state = setup("sellerSubmit", true, "   ");
    await state.run();
    assert.equal(state.calls.length, 0);
    assert.ok(state.errors().fullName);
  });
  test(`${file}: submitted legal name is trimmed and independent of buyer display name`, async () => {
    const state = setup("sellerSubmit", true, "  Nguyễn Thị Thu Hà  ");
    await state.run();
    assert.equal(state.bodies["/api/auth/register/seller"].fullName, "Nguyễn Thị Thu Hà");
  });
}
