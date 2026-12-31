import assert from "node:assert/strict";
import test from "node:test";
import { availableProducts, nextProductExpiry } from "../lib/product-availability.ts";
const now = Date.parse("2026-09-22T12:00:00Z");
const lot = (id, expiry, price = 10, stock = 1) => ({id,expiry,price,stock,discount: price === 10 ? 50 : 20});
const p = lots => ({id:1,name:"Food",lots,price:10,discount:50});
test("expired, invalid, sold-out and empty products are hidden, including cached snapshots", () => {
  const expired = new Date(now).toISOString();
  for (const lots of [[],[lot(1,expired)],[lot(1,"invalid")],[lot(1,new Date(now+1000).toISOString(),10,0)]])
    assert.deepEqual(availableProducts([p(lots)],now),[]);
});
test("a remaining live lot keeps the product visible and supplies its price", () => {
  const products = [p([lot(1,new Date(now).toISOString()), lot(2,new Date(now+1000).toISOString(),20)])];
  const [visible] = availableProducts(products,now);
  assert.deepEqual(visible.lots.map(l=>l.id),[2]);
  assert.equal(visible.price,20);
  assert.equal(visible.discount,20);
  assert.equal(products[0].lots.length,2);
  assert.equal(nextProductExpiry(products,now),now+1000);
  assert.deepEqual(availableProducts(products,now+1000),[]);
});
