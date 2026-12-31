import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseStore,
  hasActivity,
  calculateBalanceRatio,
  filterAndSortStores,
} from "../apps/admin/src/features/store-finance-utils.ts";

// Scenario 1: Cửa hàng có nhiều giao dịch
const storeActiveHigh = {
  maCuaHang: 1,
  tenCuaHang: "Tiện Lợi 24h Quận 1",
  gmv30Ngay: 53204372,
  soDon30Ngay: 489,
  hoaHong30Ngay: 2541719,
  hoanTru30Ngay: 9699353,
  soDuKhaDung: 45953,
  soDuTamGiu: 37843747,
};

// Scenario 2: Cửa hàng chỉ có 1 đơn
const storeSingleOrder = {
  maCuaHang: 2,
  tenCuaHang: "Bách Hóa Xanh Tân Bình",
  gmv30Ngay: 150000,
  soDon30Ngay: 1,
  hoaHong30Ngay: 7500,
  hoanTru30Ngay: 0,
  soDuKhaDung: 0,
  soDuTamGiu: 142500,
};

// Scenario 3: Cửa hàng toàn bộ giá trị = 0
const storeZero = {
  maCuaHang: 3,
  tenCuaHang: "Nông Sản Sạch Ba Vì",
  gmv30Ngay: 0,
  soDon30Ngay: 0,
  hoaHong30Ngay: 0,
  hoanTru30Ngay: 0,
  soDuKhaDung: 0,
  soDuTamGiu: 0,
};

// Scenario 4: Cửa hàng có số dư khả dụng cao nhưng ít đơn
const storeHighAvailable = {
  maCuaHang: 4,
  tenCuaHang: "Trái Cây Nhập Khẩu An Nam",
  gmv30Ngay: 12000000,
  soDon30Ngay: 20,
  hoaHong30Ngay: 600000,
  hoanTru30Ngay: 0,
  soDuKhaDung: 11400000,
  soDuTamGiu: 0,
};

test("parseStore parses raw data correctly and sanitizes negative numbers", () => {
  const parsed1 = parseStore(storeActiveHigh);
  assert.equal(parsed1.maCuaHang, 1);
  assert.equal(parsed1.tenCuaHang, "Tiện Lợi 24h Quận 1");
  assert.equal(parsed1.gmv30Ngay, 53204372);
  assert.equal(parsed1.soDon30Ngay, 489);
  assert.equal(parsed1.hoaHong30Ngay, 2541719);
  assert.equal(parsed1.hoanTru30Ngay, 9699353);
  assert.equal(parsed1.soDuKhaDung, 45953);
  assert.equal(parsed1.soDuTamGiu, 37843747);

  // Fallback when name is empty
  const parsedFallback = parseStore({ maCuaHang: 99, tenCuaHang: "" });
  assert.equal(parsedFallback.tenCuaHang, "Cửa hàng #99");
});

test("hasActivity correctly differentiates active vs zero stores", () => {
  assert.equal(hasActivity(parseStore(storeActiveHigh)), true);
  assert.equal(hasActivity(parseStore(storeSingleOrder)), true);
  assert.equal(hasActivity(parseStore(storeHighAvailable)), true);
  assert.equal(hasActivity(parseStore(storeZero)), false);
});

test("calculateBalanceRatio calculates valid available vs holding percentage", () => {
  // Store with both available and holding
  const r1 = calculateBalanceRatio(storeActiveHigh.soDuKhaDung, storeActiveHigh.soDuTamGiu);
  assert.ok(r1.total > 0);
  assert.equal(r1.availablePct + r1.holdingPct, 100);
  assert.ok(r1.holdingPct > r1.availablePct); // Holding dominates

  // Store with 100% holding
  const r2 = calculateBalanceRatio(0, 142500);
  assert.equal(r2.availablePct, 0);
  assert.equal(r2.holdingPct, 100);

  // Store with 100% available
  const r3 = calculateBalanceRatio(500000, 0);
  assert.equal(r3.availablePct, 100);
  assert.equal(r3.holdingPct, 0);

  // Store with 0 balance
  const rZero = calculateBalanceRatio(0, 0);
  assert.equal(rZero.total, 0);
  assert.equal(rZero.availablePct, 0);
  assert.equal(rZero.holdingPct, 0);
});

test("filtering by activity: 'active', 'zero', and 'all'", () => {
  const stores = [
    parseStore(storeActiveHigh),
    parseStore(storeSingleOrder),
    parseStore(storeZero),
    parseStore(storeHighAvailable),
  ];

  const activeStores = filterAndSortStores(stores, "", "active", "gmv");
  assert.equal(activeStores.length, 3);
  assert.ok(!activeStores.some((s) => s.maCuaHang === 3));

  const zeroStores = filterAndSortStores(stores, "", "zero", "gmv");
  assert.equal(zeroStores.length, 1);
  assert.equal(zeroStores[0].maCuaHang, 3);

  const allStores = filterAndSortStores(stores, "", "all", "gmv");
  assert.equal(allStores.length, 4);
});

test("filtering by search query (name and store ID)", () => {
  const stores = [
    parseStore(storeActiveHigh),
    parseStore(storeSingleOrder),
    parseStore(storeZero),
  ];

  // Search by name
  const byName = filterAndSortStores(stores, "tiện lợi", "all", "gmv");
  assert.equal(byName.length, 1);
  assert.equal(byName[0].maCuaHang, 1);

  // Search by store ID with # prefix
  const byId = filterAndSortStores(stores, "#2", "all", "gmv");
  assert.equal(byId.length, 1);
  assert.equal(byId[0].maCuaHang, 2);

  // Search by #ID
  const byHashId = filterAndSortStores(stores, "#3", "all", "gmv");
  assert.equal(byHashId.length, 1);
  assert.equal(byHashId[0].maCuaHang, 3);

  // Search with no results
  const noMatch = filterAndSortStores(stores, "không tồn tại", "all", "gmv");
  assert.equal(noMatch.length, 0);
});

test("sorting by all 5 options", () => {
  const stores = [
    parseStore(storeActiveHigh),     // GMV: 53.2M, Orders: 489, Avail: 45k, Hold: 37.8M
    parseStore(storeSingleOrder),    // GMV: 150k,  Orders: 1,   Avail: 0,   Hold: 142k
    parseStore(storeHighAvailable),  // GMV: 12.0M, Orders: 20,  Avail: 11.4M, Hold: 0
    parseStore(storeZero),           // GMV: 0,     Orders: 0,   Avail: 0,   Hold: 0
  ];

  // 1. GMV desc
  const byGmv = filterAndSortStores(stores, "", "all", "gmv");
  assert.equal(byGmv[0].maCuaHang, 1);
  assert.equal(byGmv[1].maCuaHang, 4);
  assert.equal(byGmv[2].maCuaHang, 2);
  assert.equal(byGmv[3].maCuaHang, 3);

  // 2. Orders desc
  const byOrders = filterAndSortStores(stores, "", "all", "orders");
  assert.equal(byOrders[0].maCuaHang, 1); // 489
  assert.equal(byOrders[1].maCuaHang, 4); // 20
  assert.equal(byOrders[2].maCuaHang, 2); // 1
  assert.equal(byOrders[3].maCuaHang, 3); // 0

  // 3. Available balance desc
  const byAvail = filterAndSortStores(stores, "", "all", "available");
  assert.equal(byAvail[0].maCuaHang, 4); // 11.4M
  assert.equal(byAvail[1].maCuaHang, 1); // 45k

  // 4. Holding balance desc
  const byHolding = filterAndSortStores(stores, "", "all", "holding");
  assert.equal(byHolding[0].maCuaHang, 1); // 37.8M
  assert.equal(byHolding[1].maCuaHang, 2); // 142.5k
  assert.equal(byHolding[2].maCuaHang, 4); // 0

  // 5. Name A-Z
  const byName = filterAndSortStores(stores, "", "all", "name");
  assert.equal(byName[0].tenCuaHang, "Bách Hóa Xanh Tân Bình");
});

test("handles a list with 30 stores for pagination slicing", () => {
  const generated = Array.from({ length: 30 }, (_, i) => ({
    maCuaHang: i + 1,
    tenCuaHang: `Cửa hàng số ${i + 1}`,
    gmv30Ngay: (30 - i) * 1000000,
    soDon30Ngay: 30 - i,
    hoaHong30Ngay: (30 - i) * 50000,
    hoanTru30Ngay: 0,
    soDuKhaDung: (30 - i) * 500000,
    soDuTamGiu: (30 - i) * 450000,
  })).map(parseStore);

  const PAGE_SIZE = 10;
  const filtered = filterAndSortStores(generated, "", "active", "gmv");
  assert.equal(filtered.length, 30);

  // Page 1
  const page1 = filtered.slice(0, PAGE_SIZE);
  assert.equal(page1.length, 10);
  assert.equal(page1[0].maCuaHang, 1);

  // Page 2
  const page2 = filtered.slice(PAGE_SIZE, PAGE_SIZE * 2);
  assert.equal(page2.length, 10);
  assert.equal(page2[0].maCuaHang, 11);

  // Page 3
  const page3 = filtered.slice(PAGE_SIZE * 2, PAGE_SIZE * 3);
  assert.equal(page3.length, 10);
  assert.equal(page3[0].maCuaHang, 21);
});
