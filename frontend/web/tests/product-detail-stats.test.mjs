import assert from "node:assert/strict";
import test from "node:test";
import { enrich, loadProductDetail } from "../features/catalog/catalog-api.ts";

async function withDetail(detail, check) {
  const previousFetch = globalThis.fetch;
  const previousApi = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "http://api.test";
  let requests = 0;
  globalThis.fetch = async (url) => {
    requests++;
    assert.equal(url, "http://api.test/api/products/7");
    return Response.json(detail);
  };
  try { await check(() => requests); }
  finally {
    globalThis.fetch = previousFetch;
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
}
const cached = { id: 7, name: "Cached product", rating: 5, reviewCount: 14, soldCount: 9, lots: [] };
const lots = [{ maLo: 2, hanSuDung: new Date(Date.now() + 86400000).toISOString(), soLuongTon: 3, price: { giaBan: 100, phanTramGiam: 20 } }];

test("detail replaces cached rating and review count with live zero values", async () => {
  await withDetail({ product: { diemDanhGiaTrungBinh: 0, soLuotDanhGia: 0 }, soldCount: 0, lots }, async () => {
    const result = await enrich(cached);
    assert.equal(result.rating, 0);
    assert.equal(result.reviewCount, 0);
    assert.equal(result.soldCount, 0);
    assert.equal(result.lots[0].id, 2);
    assert.equal(result.price, 100);
    assert.equal(cached.reviewCount, 14);
  });
});

test("a direct detail link loads product, images and lots with one request", async () => {
  await withDetail({ product: { maSanPham: 7, tenSanPham: "Fresh product", maDanhMuc: 2, moTa: "Full description", hinhAnh: "https://images.test/main.jpg" }, anhPhu: ["https://images.test/extra.jpg"], soldCount: 20, lots }, async (count) => {
    const result = await loadProductDetail(7, [{ maDanhMuc: 2, tenDanhMuc: "Food" }]);
    assert.equal(count(), 1);
    assert.equal(result.name, "Fresh product");
    assert.equal(result.description, "Full description");
    assert.equal(result.category, "Food");
    assert.ok(result.images.includes("https://images.test/extra.jpg"));
    assert.equal(result.lots[0].id, 2);
    assert.equal(result.soldCount, 20);
    assert.equal(result.price, 100);
  });
});

test("detail keeps the rescue cutoff and excludes a lot past its selling window", async () => {
  await withDetail({ product: { maSanPham: 7 }, lots: [{ ...lots[0], availableUntil: new Date(Date.now() - 1000).toISOString() }] }, async () => {
    const result = await loadProductDetail(7, []);
    assert.deepEqual(result.lots, []);
    assert.equal(result.price, null);
  });
});

test("detail navigation can cancel an outstanding request", async () => {
  const previousFetch = globalThis.fetch;
  const previousApi = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "http://api.test";
  const controller = new AbortController();
  let signal;
  globalThis.fetch = async (_url, options) => {
    signal = options.signal;
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
  };
  try {
    const pending = loadProductDetail(7, [], controller.signal);
    controller.abort();
    await assert.rejects(pending);
    assert.equal(signal.aborted, true);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
});

test("detail replaces cached statistics when new reviews arrive", async () => {
  await withDetail({ product: { diemDanhGiaTrungBinh: 4.5, soLuotDanhGia: 16 }, soldCount: 20, lots }, async () => {
    const result = await enrich(cached);
    assert.equal(result.rating, 4.5);
    assert.equal(result.reviewCount, 16);
    assert.equal(result.soldCount, 20);
  });
});
