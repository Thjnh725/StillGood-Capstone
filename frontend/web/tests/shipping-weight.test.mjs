import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PRODUCT_WEIGHT_GRAM, shippingWeight } from "../features/checkout/shipping-defaults.ts";

test("legacy products use the named default and quantity", () => {
  assert.equal(DEFAULT_PRODUCT_WEIGHT_GRAM, 500);
  assert.equal(shippingWeight([{ quantity: 2 }, { weightGrams: null, quantity: 1 }]), 1500);
});
test("known product weights are multiplied by quantities", () => {
  assert.equal(shippingWeight([{ weightGrams: 1200, quantity: 3 }, { weightGrams: 100, quantity: 2 }]), 3800);
  assert.equal(shippingWeight([]), 0);
});
test("checkout groups compute weights independently", () => {
  const groups = [[{ quantity: 2 }], [{ weightGrams: 1200, quantity: 2 }]];
  assert.deepEqual(groups.map(shippingWeight), [1000, 2400]);
});
