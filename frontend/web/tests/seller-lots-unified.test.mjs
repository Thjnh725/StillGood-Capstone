import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-resolve.mjs";
const { lotExpiry, expiryLabel, canRepriceLot } =
  await import("../apps/seller/src/features/seller/lot-expiry.ts");
const { lotList } =
  await import("../apps/seller/src/features/seller/lot-list.ts");
const { lotInventorySummary } =
  await import("../apps/seller/src/features/seller/lot-inventory-summary.ts");
const { loadStoreProducts } =
  await import("../apps/seller/src/features/seller/load-store-products.ts");
const { lotPriceRequest, automaticPriceRequest, applyAutomaticPriceBatch } =
  await import("../apps/seller/src/features/seller/lot-price-action.ts");
const { parseSellerSearch, serializeSellerSearch, sameSellerRoute } =
  await import("../apps/seller/src/features/seller/seller-history.ts");

const now = Date.parse("2026-11-13T16:59:59Z"); // 23:59:59 Vietnam
const products = [
  { maSanPham: 1, maCuaHang: 10, tenSanPham: "Bún", maSKU: "SKU-ONE" },
  { maSanPham: 2, maCuaHang: 20 },
];
const lot = (maLo, hanSuDung, extra = {}) => ({
  maLo,
  maSanPham: 1,
  hanSuDung,
  soLuongTon: 5,
  trangThai: "ACTIVE",
  tuDongDieuChinhGia: true,
  ...extra,
});
const rows = [
  lot(1, "2026-11-13T16:59:58Z"),
  lot(2, "2026-11-13T16:59:59.500Z"),
  lot(3, "2026-11-13T17:00:00Z"),
  lot(4, "2026-11-16T16:59:59Z"),
  lot(5, "2026-11-16T17:00:00Z"),
  lot(6, "2026-11-20T16:59:59Z"),
  lot(7, "2026-11-20T17:00:00Z"),
  lot(8, "2026-11-27T16:59:59Z"),
  lot(9, "2026-11-27T17:00:00Z"),
  lot(10, "invalid"),
];
const view = (filters = {}, page = 1, size = 25, input = rows) =>
  lotList(input, products, 10, "all", 0, page, size, now, filters);

test("Vietnam calendar groups cover exact deadline, midnight and every group boundary", () => {
  assert.deepEqual(
    rows.map((l) => lotExpiry(l.hanSuDung, now).group),
    [
      "expired",
      "today",
      "1-3",
      "1-3",
      "4-7",
      "4-7",
      "8-14",
      "8-14",
      "over14",
      "unknown",
    ],
  );
  assert.equal(lotExpiry(rows[1].hanSuDung, now + 500).group, "expired");
  assert.equal(lotExpiry(rows[2].hanSuDung, now).days, 1);
  assert.equal(lotExpiry("2026-11-14T16:59:59Z", now + 1000).group, "today");
  assert.equal(lotExpiry("2026-11-14T16:59:59", now + 1000).group, "today");
  assert.deepEqual(
    lotExpiry("2026-11-14T23:59:59+07:00", now),
    lotExpiry("2026-11-14T16:59:59Z", now),
  );
  assert.equal(expiryLabel(rows[1].hanSuDung, now), "Hết hạn hôm nay");
  assert.equal(expiryLabel("", now), "Chưa rõ HSD");
});

test("counts and filters share classification, before pagination", () => {
  const all = view();
  for (const group of [
    "expired",
    "today",
    "1-3",
    "4-7",
    "8-14",
    "over14",
    "unknown",
    "near",
  ]) {
    const selected = view({ expiry: group }, 1, 1);
    assert.equal(selected.total, all.expiryCounts[group]);
    assert.ok(selected.items.length <= 1);
  }
  assert.equal(
    Object.entries(all.expiryCounts)
      .filter(([key]) => !["all", "near"].includes(key))
      .reduce((n, [, count]) => n + count, 0),
    all.total,
  );
  assert.equal(view({ expiry: "near" }).total, 7);
});

test("stock, recorded business status and expiry remain independent", () => {
  const input = [
    lot(1, "2026-11-15T00:00:00Z", { soLuongTon: 0, trangThai: "SOLD_OUT" }),
    lot(2, "2026-11-12T00:00:00Z", { trangThai: "PAUSED" }),
  ];
  assert.equal(
    view({ stock: "sold-out", expiry: "1-3" }, 1, 25, input).total,
    1,
  );
  assert.equal(
    view(
      { stock: "in-stock", expiry: "expired", status: "PAUSED" },
      1,
      25,
      input,
    ).total,
    1,
  );
  assert.equal(
    view({}, 1, 25, input).items.find((l) => l.maLo === 2).trangThai,
    "PAUSED",
  );
  assert.equal(canRepriceLot(input[0], now), false);
  assert.equal(canRepriceLot(input[1], now), false);
  assert.equal(canRepriceLot(lot(3, rows[1].hanSuDung), now), true);
});

test("one row per immutable lot ID despite duplicate inputs or historical alert fields", () => {
  const input = [
    lot(1, rows[4].hanSuDung, {
      maLoCuaNguoiBan: "LOT-01",
      soNgayConLai: -999,
    }),
    lot(1, rows[4].hanSuDung, { maLoCuaNguoiBan: "LOT-01", soNgayConLai: 999 }),
    lot(2, rows[4].hanSuDung, { maLoCuaNguoiBan: "LOT-01" }),
    lot(3, rows[4].hanSuDung, { maSanPham: 2 }),
  ];
  const before = structuredClone(input);
  assert.deepEqual(
    view({ expiry: "4-7" }, 1, 25, input).items.map((l) => l.maLo),
    [1, 2],
  );
  assert.deepEqual(input, before);
  assert.equal(view({}, 1, 25, input).expiryCounts["4-7"], 2);
});

test("search, pricing, product scope, direct lot and stale pages compose", () => {
  const input = rows.map((l) => ({
    ...l,
    maLoCuaNguoiBan: `LOT-${l.maLo}`,
    tuDongDieuChinhGia: l.maLo !== 5,
  }));
  assert.equal(
    view({ query: "sku-one", pricing: "manual", expiry: "4-7" }, 1, 25, input)
      .items[0].maLo,
    5,
  );
  assert.equal(view({ query: "LOT-5" }, 1, 25, input).total, 1);
  assert.equal(view({ query: "bún" }, 99, 3, input).currentPage, 4);
  assert.deepEqual(
    view({ lotId: 9 }, 99, 1, input).items.map((l) => l.maLo),
    [9],
  );
  assert.equal(lotList(input, products, 10, "all", 2, 1, 25, now).total, 0);
});

test("current inventory aggregates deduplicate and ignore stale alert snapshots", () => {
  const input = [
    rows[0],
    rows[0],
    rows[2],
    lot(11, rows[2].hanSuDung, { soLuongTon: 0 }),
    lot(12, rows[2].hanSuDung, { trangThai: "DISPOSED", soLuongTon: 100 }),
  ];
  const summary = lotInventorySummary(input, now);
  assert.equal(summary.buckets.total, 10);
  assert.equal(summary.expiredUnits, 5);
  assert.equal(summary.nearExpiryUnits, 5);
  assert.equal(summary.nearExpiryInventoryPercent, 50);
});

test("inventory loads all product pages, and fails instead of silently truncating", async () => {
  const calls = [];
  const result = await loadStoreProducts(10, async (path) => {
    calls.push(path);
    const page = Number(new URL(path, "http://test").searchParams.get("page"));
    return {
      total: 201,
      items: Array.from({ length: page < 3 ? 100 : 1 }, (_, i) => ({
        maSanPham: (page - 1) * 100 + i + 1,
      })),
    };
  });
  assert.equal(result.items.length, 201);
  assert.equal(calls.length, 3);
  assert.ok(calls.every((p) => p.includes("storeId=10")));
  await assert.rejects(
    loadStoreProducts(10, async () => ({ total: 201, items: [] })),
    /Danh sách/,
  );
});

test("price request DTOs support manual, percent, restoring auto and freezing current price", () => {
  assert.deepEqual(lotPriceRequest("price", 12000, "test"), {
    tuDong: false,
    giaBan: 12000,
    phanTramGiam: null,
    lyDo: "test",
  });
  assert.equal(lotPriceRequest("percent", 15, "test").phanTramGiam, 15);
  assert.equal(
    automaticPriceRequest({ price: { giaBan: 12345 } }, false).giaBan,
    12345,
  );
  assert.equal(automaticPriceRequest({}, true).tuDong, true);
  assert.equal(automaticPriceRequest({}, true).giaBan, null);
  assert.throws(() => automaticPriceRequest({}, false), /Không xác định/);
});

test("legacy expiry bookmarks, direct lots and history route round trips", () => {
  const legacy = parseSellerSearch("?tab=expiry");
  assert.equal(legacy.tab, "lots");
  assert.equal(legacy.lotExpiry, "near");
  assert.equal(serializeSellerSearch(legacy), "?tab=lots&expiry=near");
  const direct = parseSellerSearch("?tab=lots&lot=123&expiry=expired");
  assert.equal(direct.lotId, 123);
  assert.equal(
    sameSellerRoute(direct, parseSellerSearch(serializeSellerSearch(direct))),
    true,
  );
  assert.equal(sameSellerRoute(direct, { ...direct, lotId: 124 }), false);
  assert.equal(
    parseSellerSearch("?tab=lots&lot=-1&expiry=invalid").lotId,
    undefined,
  );
  assert.equal(parseSellerSearch("?tab=orders&lot=123").lotId, undefined);
});

test("bulk auto toggle keeps manual prices unchanged and preserves confirmed progress after failure", async () => {
  const input = [
    lot(1, rows[4].hanSuDung, { price: { giaBan: 1234 } }),
    lot(2, rows[4].hanSuDung, {
      tuDongDieuChinhGia: false,
      price: { giaBan: 1000 },
    }),
  ];
  const writes = [],
    applied = [];
  await applyAutomaticPriceBatch(
    input,
    false,
    async (id, body) => writes.push([id, body]),
    (id) => applied.push(id),
  );
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], 1);
  assert.equal(writes[0][1].giaBan, 1234);
  assert.deepEqual(applied, [1, 2]);
  const progress = [];
  await assert.rejects(
    applyAutomaticPriceBatch(
      [input[0], { ...input[0], maLo: 3 }],
      false,
      async (id) => {
        if (id === 3) throw new Error("server rejected");
      },
      (id) => progress.push(id),
    ),
    /server rejected/,
  );
  assert.deepEqual(progress, [1]);
});
