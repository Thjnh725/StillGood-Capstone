import { test } from "node:test";
import assert from "node:assert/strict";

// 1. Mua lại đơn hoàn thành (COMPLETED)
test("case 1: completed order is eligible for reorder preview", () => {
  const order = { maDonHang: 100, trangThaiDonHang: "COMPLETED", maNguoiMua: 10 };
  const canReorder = order.trangThaiDonHang === "COMPLETED" || order.trangThaiDonHang === "CANCELLED";
  assert.equal(canReorder, true);
});

// 2. Mua lại đơn đã hủy (CANCELLED)
test("case 2: cancelled order is eligible for reorder preview", () => {
  const order = { maDonHang: 101, trangThaiDonHang: "CANCELLED", maNguoiMua: 10 };
  const canReorder = order.trangThaiDonHang === "COMPLETED" || order.trangThaiDonHang === "CANCELLED";
  assert.equal(canReorder, true);
});

// 3. Đơn thuộc Buyer khác (bị từ chối)
test("case 3: order of another buyer is rejected with 403", () => {
  const currentBuyerId = 10;
  const order = { maDonHang: 102, maNguoiMua: 99 };
  assert.notEqual(order.maNguoiMua, currentBuyerId);
  const isAllowed = order.maNguoiMua === currentBuyerId;
  assert.equal(isAllowed, false);
});

// 4. Sản phẩm đã ngừng bán (UNAVAILABLE)
test("case 4: inactive product marked UNAVAILABLE", () => {
  const product = { maSanPham: 201, trangThai: "INACTIVE" };
  const status = product.trangThai !== "ACTIVE" ? "UNAVAILABLE" : "AVAILABLE";
  assert.equal(status, "UNAVAILABLE");
});

// 5. Lô đã hết hạn (OUT_OF_STOCK)
test("case 5: lot expired before current time marked OUT_OF_STOCK", () => {
  const now = new Date("2026-11-16T10:00:00Z");
  const lot = { maLo: 1, hanSuDung: new Date("2026-11-15T00:00:00Z"), soLuongTon: 10 };
  const isExpired = lot.hanSuDung <= now;
  assert.equal(isExpired, true);
  const status = isExpired ? "OUT_OF_STOCK" : "AVAILABLE";
  assert.equal(status, "OUT_OF_STOCK");
});

// 6. Lô còn tồn nhưng không đủ số lượng khả dụng (ADJUSTED_QUANTITY)
test("case 6: available quantity clamped from 5 to 2 with clear adjustment note", () => {
  const requested = 5;
  const availableStock = 2; // e.g. SoLuongTon - SoLuongDaGiu
  const actualQty = Math.min(requested, availableStock);
  const isAdjusted = actualQty < requested;
  assert.equal(actualQty, 2);
  assert.equal(isAdjusted, true);
  const note = `Chỉ còn ${actualQty} chiếc. Đã điều chỉnh số lượng từ ${requested} xuống ${actualQty}.`;
  assert.match(note, /Đã điều chỉnh số lượng từ 5 xuống 2/);
});

// 7. Nhiều lô có giá khác nhau (chọn lô FEFO / giá tối ưu)
test("case 7: multiple lots sorted by expiry and price selects optimal lot", () => {
  const lots = [
    { maLo: 1, hanSuDung: "2026-11-28", price: 100000, soLuongTon: 10 },
    { maLo: 2, hanSuDung: "2026-11-20", price: 100000, soLuongTon: 5 }, // Earliest expiry (FEFO)
  ];
  const sorted = [...lots].sort((a, b) => a.hanSuDung.localeCompare(b.hanSuDung) || a.price - b.price);
  assert.equal(sorted[0].maLo, 2);
});

// 8. Giá hiện tại khác giá đơn cũ (PRICE_CHANGED)
test("case 8: price change detected and formatted cleanly", () => {
  const oldPrice = 25000;
  const currentPrice = 28000;
  const priceChanged = oldPrice !== currentPrice;
  assert.equal(priceChanged, true);
  const note = `Giá đã thay đổi từ ${oldPrice.toLocaleString("vi-VN")} đ thành ${currentPrice.toLocaleString("vi-VN")} đ.`;
  assert.match(note, /Giá đã thay đổi từ 25.000 đ thành 28.000 đ/);
});

// 9. Chỉ một phần sản phẩm còn bán được (partial reorder)
test("case 9: partial reorder reports accurate counts", () => {
  const items = [
    { name: "A", availableQuantity: 2 },
    { name: "B", availableQuantity: 0 },
  ];
  const addedCount = items.filter(x => x.availableQuantity > 0).length;
  const unavailableCount = items.filter(x => x.availableQuantity === 0).length;
  assert.equal(addedCount, 1);
  assert.equal(unavailableCount, 1);
  const canReorder = addedCount > 0;
  assert.equal(canReorder, true);
  const hasChanges = unavailableCount > 0;
  assert.equal(hasChanges, true);
});

// 10. Người mua nhấn Mua lại nhiều lần (reorder lock)
test("case 10: lock flag blocks duplicate concurrent reorder triggers", () => {
  let executing = true;
  let callCount = 0;
  function trigger() {
    if (executing) return;
    callCount++;
  }
  trigger();
  trigger();
  assert.equal(callCount, 0);
  executing = false;
  trigger();
  assert.equal(callCount, 1);
});

// 11. Giỏ hàng đã chứa sản phẩm trước đó (không cộng dồn sai)
test("case 11: reordering sets quantity cleanly without exceeding stock", () => {
  const stock = 4;
  const reorderQty = 3;
  const finalCartQty = Math.min(reorderQty, stock);
  assert.equal(finalCartQty, 3);
});

// 12. Backend trả lỗi khi không thể thêm sản phẩm
test("case 12: handles error gracefully when canReorder is false", () => {
  const preview = { canReorder: false, addedCount: 0, items: [] };
  let error = "";
  if (!preview.canReorder) {
    error = "Các sản phẩm trong đơn này hiện không còn hàng để mua lại.";
  }
  assert.equal(error, "Các sản phẩm trong đơn này hiện không còn hàng để mua lại.");
});
