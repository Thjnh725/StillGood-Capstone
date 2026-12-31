import { test } from "node:test";
import assert from "node:assert/strict";
import { shipmentPage } from "../wwwroot/shipment-list.mjs";

const rows = Array.from({ length: 66 }, (_, i) => ({ maDonHang: 100 - i, maVanDon: `ABC${i}`, tenNguoiNhan: i === 3 ? "Nguyễn Văn Đạt" : "Khách hàng", tenCuaHang: "Cửa hàng", trangThai: i === 20 ? "RESCHEDULED" : "READY_FOR_PICKUP", soTienCOD: i * 1000 }));
test("66 shipments render only ten rows per page and six on the last page", () => {
  const first = shipmentPage(rows, "", "newest", 1);
  assert.equal(first.total, 66); assert.equal(first.pages, 7); assert.equal(first.items.length, 10);
  assert.equal(shipmentPage(rows, "", "newest", 7).items.length, 6);
});
test("search matches names without accents and full shipment codes", () => {
  assert.equal(shipmentPage(rows, "nguyen van dat", "newest", 1).items[0].maVanDon, "ABC3");
  assert.equal(shipmentPage(rows, "ABC65", "newest", 1).total, 1);
  assert.equal(shipmentPage(rows, "not-found", "newest", 1).total, 0);
});
test("COD and redelivery sort without mutating API order or business fields", () => {
  const before = structuredClone(rows);
  assert.equal(shipmentPage(rows, "", "cod", 1).items[0].soTienCOD, 65000);
  assert.equal(shipmentPage(rows, "", "retry", 1).items[0].trangThai, "RESCHEDULED");
  assert.deepEqual(rows, before);
});
test("search or refreshed data clamps page into valid range", () => {
  const result = shipmentPage(rows, "ABC65", "newest", 7);
  assert.equal(result.page, 1); assert.equal(result.items.length, 1);
});
