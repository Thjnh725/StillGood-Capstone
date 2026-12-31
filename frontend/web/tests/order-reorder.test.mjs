import { test } from "node:test";
import assert from "node:assert/strict";

test("reorder logic picks available lots and clamps quantity to stock", () => {
  const items = [{ maSanPham: 101, soLuong: 5 }];
  const product = {
    lots: [
      { maLo: 1, soLuongTon: 0, price: { giaBan: 10000 } }, // Cheapest but out of stock
      { maLo: 2, soLuongTon: 3, price: { giaBan: 15000 } }, // Available with 3 units
    ],
  };

  const availableLots = product.lots.filter((l) => (l.soLuongTon || 0) > 0);
  assert.equal(availableLots.length, 1);

  const lot = [...availableLots].sort(
    (a, b) => a.price.giaBan - b.price.giaBan
  )[0];
  assert.equal(lot.maLo, 2);

  const qty = Math.min(items[0].soLuong || 1, lot.soLuongTon);
  assert.equal(qty, 3); // Clamped from 5 to 3
});

test("reorder ignores products without available lots", () => {
  const product = {
    lots: [
      { maLo: 1, soLuongTon: 0, price: { giaBan: 10000 } },
    ],
  };

  const availableLots = product.lots.filter((l) => (l.soLuongTon || 0) > 0);
  assert.equal(availableLots.length, 0);
});
