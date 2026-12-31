import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-resolve.mjs";

const { lotList, effectiveLotStatus } = await import("../apps/seller/src/features/seller/lot-list.ts");
const { lotDateErrors } = await import("../apps/seller/src/features/seller/lot-date-validation.ts");
const { isExpiredAlert, sortExpiryAlerts } = await import("../apps/seller/src/features/seller/expiry-alerts.ts");
const now = Date.parse("2026-11-04T05:00:00Z");
const products = [{ maSanPham: 1, maCuaHang: 10 }, { maSanPham: 2, maCuaHang: 20 }];
const lots = [
  { maLo: 1, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 3, hanSuDung: "2026-11-05T05:00:00Z", tuDongDieuChinhGia: false },
  { maLo: 2, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 0, hanSuDung: "2026-11-10T05:00:00Z" },
  { maLo: 3, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 5, hanSuDung: "2026-11-04T05:00:00Z" },
  { maLo: 4, maSanPham: 2, trangThai: "ACTIVE", soLuongTon: 100, hanSuDung: "2026-11-05T05:00:00Z" },
];
const view = (filter = "all", page = 1, pageSize = 25, productId = 0) => lotList(lots, products, 10, filter, productId, page, pageSize, now);

test("seller lot UI keeps V2 store ownership and does not mutate shared inventory", () => {
  const before = structuredClone(lots);
  assert.deepEqual(view().items.map((lot) => lot.maLo), [1, 2, 3]);
  assert.equal(view().summary.total, 3);
  assert.deepEqual(lots, before);
});

test("active, expired, empty-stock and manual filters use V2 fields and the exact expiry instant", () => {
  assert.deepEqual(view("active").items.map((lot) => lot.maLo), [1]);
  assert.deepEqual(view("expired").items.map((lot) => lot.maLo), [3]);
  assert.deepEqual(view("sold-out").items.map((lot) => lot.maLo), [2]);
  assert.deepEqual(view("manual").items.map((lot) => lot.maLo), [1]);
  assert.equal(effectiveLotStatus("ACTIVE", "2026-11-04T05:00:00Z", now), "EXPIRED");
  assert.equal(effectiveLotStatus("ACTIVE", "2026-11-04T05:00:00.001Z", now), "ACTIVE");
});

test("lot pagination clamps a stale page after filtering and rejects another store's product filter", () => {
  assert.equal(view("all", 99, 2).currentPage, 2);
  assert.deepEqual(view("all", 99, 2).items.map((lot) => lot.maLo), [3]);
  assert.equal(view("active", 99, 2).currentPage, 1);
  assert.equal(view("all", 1, 25, 2).total, 0);
});

test("new date hints agree with V2's existing date-to-ISO request semantics", () => {
  assert.ok(lotDateErrors("", "2026-11-04", now).hanSuDung);
  assert.deepEqual(lotDateErrors("2026-11-03", "2026-11-05", now), {});
  assert.ok(lotDateErrors("2026-11-06", "2026-11-05", now).ngaySanXuat);
});

test("lotList pushes expired lots to the end without scrambling active lots", () => {
  const mixed = [
    { maLo: 10, maSanPham: 1, trangThai: "EXPIRED", soLuongTon: 5, hanSuDung: "2026-11-02T05:00:00Z" },
    { maLo: 11, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 4, hanSuDung: "2026-11-10T05:00:00Z" },
    { maLo: 12, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 2, hanSuDung: "2026-11-03T05:00:00Z" },
    { maLo: 13, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 9, hanSuDung: "2026-11-06T05:00:00Z" },
  ];
  assert.deepEqual(
    lotList(mixed, products, 10, "all", 0, 1, 25, now).items.map((l) => l.maLo),
    [11, 13, 10, 12],
  );
});

test("all past-expiry lots go last regardless of status, before pagination and in filtered views", () => {
  const mixed = [
    { maLo: 20, maSanPham: 1, trangThai: "SOLD_OUT", soLuongTon: 0, hanSuDung: "2026-11-03T05:00:00Z", tuDongDieuChinhGia: false },
    { maLo: 21, maSanPham: 1, trangThai: "ACTIVE", soLuongTon: 4, hanSuDung: "2026-11-10T05:00:00Z", tuDongDieuChinhGia: false },
    { maLo: 22, maSanPham: 1, trangThai: "INACTIVE", soLuongTon: 2, hanSuDung: "2026-11-04T05:00:00Z", tuDongDieuChinhGia: false },
    { maLo: 23, maSanPham: 1, trangThai: "SOLD_OUT", soLuongTon: 0, hanSuDung: "2026-11-06T05:00:00Z", tuDongDieuChinhGia: false },
  ];
  const before = structuredClone(mixed);
  for (const filter of ["all", "manual"]) {
    assert.deepEqual(lotList(mixed, products, 10, filter, 0, 1, 2, now).items.map(l => l.maLo), [21, 23]);
    assert.deepEqual(lotList(mixed, products, 10, filter, 0, 2, 2, now).items.map(l => l.maLo), [20, 22]);
  }
  assert.deepEqual(lotList(mixed, products, 10, "sold-out", 0, 1, 25, now).items.map(l => l.maLo), [23, 20]);
  assert.deepEqual(mixed, before);
});

test("sortExpiryAlerts puts nearest active alerts first and pushes expired rows to the bottom", () => {
  const alerts = [
    { maCanhBao: 76, loaiCanhBao: "LIGHT", soNgayConLai: 11, hanSuDung: "2026-11-20T04:49:41Z" },
    { maCanhBao: 75, loaiCanhBao: "EXPIRED", soNgayConLai: -6, hanSuDung: "2026-11-02T16:59:59Z" },
    { maCanhBao: 72, loaiCanhBao: "EXPIRED", soNgayConLai: -1, hanSuDung: "2026-11-07T16:59:59Z" },
    { maCanhBao: 70, loaiCanhBao: "MEDIUM", soNgayConLai: 5, hanSuDung: "2026-11-14T03:33:10Z" },
    { maCanhBao: 60, loaiCanhBao: "EXPIRED", soNgayConLai: 0, hanSuDung: "2026-12-06T13:06:48Z" },
    { maCanhBao: 66, loaiCanhBao: "URGENT", soNgayConLai: 2, hanSuDung: "2026-11-11T03:33:10Z" },
    { maCanhBao: 63, loaiCanhBao: "SAME_DAY", soNgayConLai: 1, hanSuDung: "2026-11-09T13:06:48Z" },
  ];
  const before = structuredClone(alerts);
  const sorted = sortExpiryAlerts(alerts);
  assert.deepEqual(alerts, before);
  assert.deepEqual(sorted.map((a) => a.maCanhBao), [63, 66, 70, 76, 60, 72, 75]);
  assert.equal(isExpiredAlert(sorted[3]), false);
  assert.equal(isExpiredAlert(sorted[4]), true);
});
