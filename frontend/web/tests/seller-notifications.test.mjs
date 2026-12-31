import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryOf, parseNotification, notificationDate, notificationTime, notificationPresentation } from "../apps/seller/src/features/notifications/notification-utils.ts";

test("routes existing order/shipping events to distinct categories", () => {
  for (const type of ["DON_HANG_MOI", "DON_BI_HUY_BOI_KHACH", "DON_DA_XAC_NHAN", "DON_DANG_CHUAN_BI", "DON_SAN_SANG_NHAN", "DON_BI_HUY", "NHAC_NHAN_HANG"]) assert.equal(categoryOf(type), "orders", type);
  for (const type of ["SHIPPER_NHAN_DON", "DON_DANG_GIAO", "DON_SAP_GIAO", "DON_GIAO_THANH_CONG", "DON_GIAO_THAT_BAI", "DON_DA_GIAO_CHO_KHACH", "DON_GIAO_LAI", "DON_DANG_HOAN", "HANG_HOAN_DEN_SHOP", "DON_DA_HOAN_VE"]) assert.equal(categoryOf(type), "shipping", type);
});
test("expiry/refund events take precedence over generic order events", () => {
  assert.equal(categoryOf("DON_HET_HAN_CAN_XU_LY"), "expiry");
  assert.equal(categoryOf("LO_SAP_HET_HAN_7_NGAY"), "expiry");
  assert.equal(categoryOf("HOAN_TIEN_THANH_CONG"), "complaints");
  for (const type of ["YEU_CAU_DOI_HOAN_MOI", "YEU_CAU_NGUOI_BAN_DONG_Y", "YEU_CAU_LEN_KHIEU_NAI"]) assert.equal(categoryOf(type), "complaints");
});
test("supports all business categories and sends unknown events to system", () => {
  for (const [type, category] of [["DANH_GIA_MOI", "reviews"], ["RUT_TIEN_DA_CHI", "finance"], ["DOANH_THU_TAM_GIU", "finance"], ["KHUYEN_MAI_MOI", "promotions"], ["KHIEU_NAI_MOI", "complaints"], ["UNKNOWN", "system"]]) assert.equal(categoryOf(type), category);
});
test("REST and realtime payloads keep entity IDs and read state", () => {
  const rest = parseNotification({ maThongBao: 5, loai: "DON_HANG_MOI", duLieu: '{"maDonHang":3998}', daDoc: true });
  const push = parseNotification({ maThongBao: 6, loai: "SHIPPER_NHAN_DON", duLieu: { maDonHang: 3537 }, amThanh: "chime" });
  assert.equal(rest.duLieu.maDonHang, 3998); assert.equal(rest.daDoc, true);
  assert.equal(push.duLieu.maDonHang, 3537); assert.equal(push.daDoc, false); assert.equal(push.amThanh, "chime");
  for (const duLieu of ["broken", "[]", "null"]) assert.deepEqual(parseNotification({ duLieu }).duLieu, {});
});
test("timestamps with explicit timezone offsets are not corrupted", () => {
  assert.equal(notificationDate("2026-10-21T10:00:00+07:00").toISOString(), "2026-10-21T03:00:00.000Z");
  assert.equal(notificationDate("2026-10-21T03:00:00").toISOString(), "2026-10-21T03:00:00.000Z");
  assert.equal(notificationTime("invalid"), "");
  assert.equal(notificationTime("2026-10-21T03:00:00", Date.parse("2026-10-21T03:15:00Z")), "15 phút trước");
});


test("expiry notifications explain severity in Vietnamese without treating old alerts as current stock", () => {
  for (const [level, tone] of [["EXPIRED", "danger"], ["URGENT", "warning"], ["MEDIUM", "info"], ["LIGHT", "info"], ["SAME_DAY", "danger"]]) {
    const item = parseNotification({ maThongBao: 1, loai: `HAN_SU_DUNG_${level}`, tieuDe: "Cảnh báo hạn sử dụng", noiDung: `Lô LOT-02: ${level}.` });
    const display = notificationPresentation(item);
    assert.equal(display.tone, tone);
    assert.ok(display.body.includes("Lô LOT-02"));
    assert.ok(!display.body.includes(level));
    assert.equal(display.action, "Kiểm tra lô hàng");
    if (level !== "EXPIRED") assert.ok(display.body.includes("tại thời điểm cảnh báo"));
  }
});

test("unrecognized notification content is preserved", () => {
  const item = parseNotification({ maThongBao: 2, loai: "HAN_SU_DUNG_NEW", tieuDe: "C?p nh?t l? h?ng", noiDung: "N?i dung m?i t? m?y ch?" });
  assert.equal(notificationPresentation(item).body, item.noiDung);
});
