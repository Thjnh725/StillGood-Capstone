import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-resolve.mjs";

const sellerRange = await import("../apps/seller/src/features/seller/revenue-range.ts");
const sharedRange = await import("../features/seller/revenue-range.ts");

for (const [label, mod] of [
  ["apps/seller", sellerRange],
  ["features/seller", sharedRange],
]) {
  test(`${label}: allows equal dates and rejects greater Từ ngày (>= Đến ngày)`, () => {
    assert.equal(mod.validateRevenueRange({ from: "2026-09-01", to: "2026-06-09" }), "Từ ngày không được sau Đến ngày.");
    assert.equal(mod.validateRevenueRange({ from: "2026-11-10", to: "2026-11-10" }), "");
  });

  test(`${label}: enforces valid dates and 366-day upper limit`, () => {
    assert.equal(mod.validateRevenueRange({ from: "", to: "2026-11-10" }), "Vui lòng chọn đầy đủ Từ ngày và Đến ngày hợp lệ.");
    assert.equal(mod.validateRevenueRange({ from: "2026-02-30", to: "2026-03-05" }), "Vui lòng chọn đầy đủ Từ ngày và Đến ngày hợp lệ.");
    assert.equal(mod.validateRevenueRange({ from: "2026-11-09", to: "2026-11-10" }), "");
    assert.equal(mod.validateRevenueRange({ from: "2026-01-01", to: "2027-01-01" }), "");
    assert.equal(mod.validateRevenueRange({ from: "2026-01-01", to: "2027-01-02" }), "Khoảng thời gian thống kê tối đa 366 ngày.");
  });

  test(`${label}: shiftIsoDate computes strict maxFrom / minTo bounds cleanly across month and year boundaries`, () => {
    assert.equal(mod.shiftIsoDate("2026-01-01", -1), "2025-12-31");
    assert.equal(mod.shiftIsoDate("2024-02-28", 1), "2024-02-29");
    assert.equal(mod.shiftIsoDate("2024-02-29", 1), "2024-03-01");
    assert.equal(mod.shiftIsoDate("invalid", 1), "");
  });

  test(`${label}: converts between ISO YYYY-MM-DD and Vietnamese dd/mm/yyyy order strictly`, () => {
    assert.equal(mod.isoToVnDate("2026-10-11"), "11/10/2026");
    assert.equal(mod.isoToVnDate("2026-11-10"), "10/11/2026");
    assert.equal(mod.isoToVnDate("2026-01-09"), "09/01/2026");
    assert.equal(mod.isoToVnDate("2026-09-06"), "06/09/2026");
    assert.equal(mod.isoToVnDate("invalid"), "");

    assert.equal(mod.parseVnDateToIso("09/01/2026"), "2026-01-09");
    assert.equal(mod.parseVnDateToIso("9/1/2026"), "2026-01-09");
    assert.equal(mod.parseVnDateToIso("09012026"), "2026-01-09");
    assert.equal(mod.parseVnDateToIso("06/09/2026"), "2026-09-06");
    assert.equal(mod.parseVnDateToIso("29/02/2024"), "2024-02-29");
    assert.equal(mod.parseVnDateToIso("29/02/2026"), "");
    assert.equal(mod.parseVnDateToIso("31/04/2026"), "");
    assert.equal(mod.parseVnDateToIso("2026-01-09"), "");
  });
}
