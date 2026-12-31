import assert from "node:assert/strict";
import test from "node:test";
import { createCatalogCache } from "../lib/catalog-cache.ts";

function setup() {
  let time = 1000;
  const values = new Map();
  const storage = { getItem: k => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const make = (source = "api-a") => createCatalogCache(source, () => storage, () => time);
  return { make, values, advance: ms => { time += ms; } };
}
const data = () => ({ products: [], stores: [], categories: [], total: 0 });

test("returning to a fresh page uses persisted data without another request", async () => {
  const env = setup();
  const cache = env.make();
  let calls = 0;
  await cache.load(2, async () => { calls++; return data(); });
  cache.rememberPage(2);
  const reopened = env.make();
  assert.equal(reopened.lastPage(), 2);
  await reopened.load(2, async () => { calls++; return data(); });
  assert.equal(calls, 1);
  assert.equal(env.make("api-b").read(2), undefined);
});

test("stale data stays readable while a single shared refresh runs", async () => {
  const env = setup();
  const cache = env.make();
  cache.write(1, data());
  env.advance(30_000);
  let resolve;
  let calls = 0;
  const fetcher = () => { calls++; return new Promise(r => { resolve = r; }); };
  const first = cache.load(1, fetcher);
  const second = cache.load(1, fetcher);
  assert.deepEqual(cache.read(1).data, data());
  assert.equal(calls, 1);
  resolve({ ...data(), total: 10 });
  await Promise.all([first, second]);
  assert.equal(cache.read(1).data.total, 10);
});

test("failed refresh preserves prior data and can be retried", async () => {
  const env = setup();
  const cache = env.make();
  cache.write(1, data());
  env.advance(31_000);
  await assert.rejects(cache.load(1, async () => { throw Error("offline"); }));
  assert.equal(cache.read(1).savedAt, 1000);
  await cache.load(1, async () => ({ ...data(), total: 2 }));
  assert.equal(cache.read(1).data.total, 2);
});

test("cache caps pages and expires after ten minutes", () => {
  const env = setup();
  const cache = env.make();
  for (let page = 1; page <= 4; page++) cache.write(page, data());
  assert.equal(cache.read(1), undefined);
  assert.ok(cache.read(4));
  env.advance(600_000);
  assert.equal(cache.read(4), undefined);
  assert.equal(env.make().lastPage(), 1);
});

test("corrupted or unavailable storage does not block catalog", async () => {
  const env = setup();
  env.values.set("stillgood:catalog:v2:api-a", "broken json");
  assert.equal(env.make().read(1), undefined);
  env.values.set("stillgood:catalog:v2:api-a", JSON.stringify({lastPage: 1, entries: [{page: 1, savedAt: 1000, data: {products: [{}]}}]}));
  assert.equal(env.make().read(1), undefined);
  const blocked = createCatalogCache("blocked", () => { throw Error("denied"); });
  await blocked.load(1, async () => data());
  assert.ok(blocked.read(1));
});

test("only public allowlisted fields are persisted and oversized entries are dropped", () => {
  const env = setup();
  const cache = env.make();
  cache.write(1, { ...data(), accessToken: "private-token",
    categories: [{maDanhMuc: 1, tenDanhMuc: "Food", privateField: "private-value"}] });
  assert.doesNotMatch([...env.values.values()][0], /private-/);
  cache.write(2, { ...data(), categories: [{maDanhMuc: 1, tenDanhMuc: "x".repeat(260_000)}] });
  assert.ok([...env.values.values()][0].length <= 250_000);
  assert.equal(cache.read(2), undefined);
});
