import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-resolve.mjs";
const { sessionIdentity } = await import("../lib/session-identity.ts");
const { voucherExpiryGroups, voucherExpiryLabel } = await import("../lib/voucher-expiry.ts");
const { defaultDraft, draftFromRow, toPayload, validateDraft } = await import("../apps/seller/src/features/seller/voucher-utils.ts");
const jwt = (sub, jti) => `header.${Buffer.from(JSON.stringify({ sub, jti })).toString("base64url")}.signature`;
test("token refresh preserves the onboarding identity; account/role switches do not share forms", () => {
  const session = { role: "Buyer", accessToken: jwt("125", "first") };
  assert.equal(sessionIdentity(session), sessionIdentity({ ...session, accessToken: jwt("125", "refresh") }));
  assert.notEqual(sessionIdentity(session), sessionIdentity({ ...session, accessToken: jwt("126", "other") }));
  assert.notEqual(sessionIdentity(session), sessionIdentity({ ...session, role: "Seller" }));
  assert.equal(sessionIdentity(null), "guest");
});
test("expiry vouchers preserve selected groups through edit and payload; ordinary codes keep no restriction", () => {
  const draft = { ...defaultDraft(), ma: "DATE20", ten: "Cận hạn", apDungCanHan: true, nhomHanSuDung: ["TODAY", "DAY1_3"] };
  const payload = toPayload(draft);
  assert.deepEqual(payload.nhomHanSuDung, ["TODAY", "DAY1_3"]);
  assert.deepEqual(draftFromRow(payload).nhomHanSuDung, ["TODAY", "DAY1_3"]);
  assert.deepEqual(toPayload({ ...draft, apDungCanHan: false }).nhomHanSuDung, []);
  assert.ok(validateDraft({ ...draft, nhomHanSuDung: [] }, false).nhomHanSuDung);
  assert.deepEqual(voucherExpiryGroups("TODAY,DAY4_7"), ["TODAY", "DAY4_7"]);
  assert.equal(voucherExpiryLabel(null), "Tất cả sản phẩm");
});
