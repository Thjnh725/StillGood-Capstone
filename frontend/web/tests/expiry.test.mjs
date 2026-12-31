import assert from "node:assert/strict";
import test from "node:test";
import { expiryTag } from "../lib/expiry.ts";

const now = Date.parse("2026-09-20T00:00:00Z");
const at = (days) => new Date(now + days * 86_400_000).toISOString();

test("expiry warning thresholds include their upper boundary", () => {
  for (const [days, tone] of [
    [1, "urgent"], [3, "urgent"], [3.001, "soon"],
    [7, "soon"], [7.001, "approaching"], [14, "approaching"],
    [14.001, "normal"],
  ]) assert.equal(expiryTag(at(days), now).tone, tone);
});

test("expired and missing dates never look like valid offers", () => {
  for (const value of [at(-1), at(0)])
    assert.equal(expiryTag(value, now).text, "Đã hết hạn");
  for (const value of [undefined, "", "invalid"])
    assert.equal(expiryTag(value, now).tone, "unknown");
  assert.match(expiryTag(at(0.5), now).text, /24 giờ/);
  assert.match(expiryTag(at(1), now).text, /Còn 1 ngày/);
  assert.match(expiryTag(at(2.5), now).text, /3 ngày/);
});

import { isUnderSevenDays } from "../lib/expiry.ts";

test("under-7-days notice: 6 days shows, exactly 7 and 8 days do not, bad dates never do", () => {
  assert.equal(isUnderSevenDays(at(6), now), true);
  assert.equal(isUnderSevenDays(at(6.99), now), true);
  assert.equal(isUnderSevenDays(at(0.01), now), true);
  assert.equal(isUnderSevenDays(at(7), now), false);
  assert.equal(isUnderSevenDays(at(8), now), false);
  assert.equal(isUnderSevenDays(at(0), now), false);
  assert.equal(isUnderSevenDays(at(-2), now), false);
  for (const value of [undefined, "", "invalid"]) assert.equal(isUnderSevenDays(value, now), false);
});
