import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-resolve.mjs";
import { notificationTarget } from "../features/notifications/notification-target.ts";

test("buyer notification opens complaint before its linked order", () => {
  assert.deepEqual(notificationTarget({ loai: "HOAN_TIEN_CAP_NHAT", duLieu: { maKhieuNai: 12, maDonHang: 34 } }), { href: "/ho-tro", complaintId: 12 });
});
test("refund without a complaint and order status open the order", () => {
  for (const loai of ["HOAN_TIEN_CAP_NHAT", "DON_DA_XAC_NHAN", "DON_BI_HUY", "DON_SAN_SANG_GIAO"])
    assert.deepEqual(notificationTarget({ loai, duLieu: { maKhieuNai: null, maDonHang: 34 } }), { href: "/don-hang/34", complaintId: 0 });
});
test("new shop and platform vouchers navigate to their respective catalogs", () => {
  assert.equal(notificationTarget({ loai: "KHUYEN_MAI_MOI", duLieu: { maCuaHang: 45 } }).href, "/cua-hang/45");
  assert.equal(notificationTarget({ loai: "KHUYEN_MAI_MOI", duLieu: { maCuaHang: null } }).href, "/");
});
test("malformed targets cannot generate an invalid route", () => {
  assert.equal(notificationTarget({ loai: "HOAN_TIEN_CAP_NHAT", duLieu: { maDonHang: "javascript:test", maKhieuNai: -1 } }).href, null);
});
