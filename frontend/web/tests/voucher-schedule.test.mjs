import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-resolve.mjs";

const sellerVouchers = await import("../apps/seller/src/features/seller/voucher-utils.ts");
const adminVouchers = await import("../apps/admin/src/features/promotions/voucher-utils.ts");

const now = new Date(2026, 10, 9, 13, 13, 0, 0); // 09/11/2026 13:13 local

for (const [label, utils] of [["seller", sellerVouchers], ["admin", adminVouchers]]) {
  const validate = changes => utils.validateDraft({ ...adminDraft(), ...changes }, false, false, now);
  test(`${label}: discount percentage accepts two decimal places and never exceeds 100`, () => {
    assert.ok(validate({ giaTri: 100.01 }).giaTri);
    assert.ok(validate({ giaTri: 5.555555 }).giaTri);
    assert.equal(validate({ giaTri: 5.55 }).giaTri, undefined);
    assert.equal(validate({ giaTri: 100 }).giaTri, undefined);
  });
  test(`${label}: minimum order is required, whole dong, and capped at 100 million`, () => {
    for (const donToiThieu of [-1, 100000001, 1.5, NaN, Infinity])
      assert.ok(validate({ donToiThieu }).donToiThieu);
    assert.equal(validate({ donToiThieu: 0 }).donToiThieu, undefined);
    assert.equal(validate({ donToiThieu: 100000000 }).donToiThieu, undefined);
  });
  test(`${label}: usage limits require whole numbers and per-customer cannot exceed total`, () => {
    assert.ok(validate({ limited: true, soLuong: 100, moiNguoiToiDa: 1000000000 }).moiNguoiToiDa);
    assert.ok(validate({ limited: true, soLuong: 1.5 }).soLuong);
    assert.ok(validate({ moiNguoiToiDa: 1.5 }).moiNguoiToiDa);
    assert.equal(validate({ limited: true, soLuong: 100, moiNguoiToiDa: 100 }).moiNguoiToiDa, undefined);
  });
}

function sellerDraft(overrides = {}) {
  return {
    ma: "SALE11",
    ten: "Khuyến mãi 11/11",
    moTa: "",
    kind: "PHAN_TRAM",
    giaTri: 10,
    capped: true,
    giamToiDa: 50000,
    donToiThieu: 100000,
    limited: false,
    soLuong: 100,
    moiNguoiToiDa: 1,
    tuNgay: "09/11/2026",
    tuGio: "13:13",
    denNgay: "11/11/2026",
    denGio: "23:59",
    ...overrides,
  };
}

function adminDraft(overrides = {}) {
  return {
    loai: "GIAM_GIA",
    ...sellerDraft(overrides),
  };
}

for (const [label, utils, makeDraft] of [
  ["seller", sellerVouchers, sellerDraft],
  ["admin", adminVouchers, adminDraft],
]) {
  test(`${label}: rejects past start date when creating or editing upcoming voucher`, () => {
    const pastCreate = utils.validateDraft(makeDraft({ tuNgay: "08/11/2026", tuGio: "23:59" }), false, false, now);
    assert.ok(pastCreate.tuNgay);

    const pastUpcomingEdit = utils.validateDraft(makeDraft({ tuNgay: "08/11/2026", tuGio: "23:59" }), true, false, now);
    assert.ok(pastUpcomingEdit.tuNgay);

    // Existing already-started voucher keeps its historical start date editable for description/end time.
    const startedEdit = utils.validateDraft(makeDraft({ tuNgay: "01/11/2026", tuGio: "09:00", denNgay: "11/11/2026" }), true, true, now);
    assert.equal(startedEdit.tuNgay, undefined);
  });

  test(`${label}: allows start date today even a few minutes earlier while typing form`, () => {
    const errs = utils.validateDraft(makeDraft({ tuNgay: "09/11/2026", tuGio: "13:10", denNgay: "11/11/2026", denGio: "23:59" }), false, false, now);
    assert.deepEqual(errs, {});
  });

  test(`${label}: enforces end >= start date including hour/minute`, () => {
    // Same date, earlier time -> invalid
    const earlierSameDay = utils.validateDraft(makeDraft({ tuNgay: "09/11/2026", tuGio: "13:13", denNgay: "09/11/2026", denGio: "13:12" }), false, false, now);
    assert.ok(earlierSameDay.thoiGian);

    // Same date and minute is allowed, provided it is still in the future.
    const equalMinute = utils.validateDraft(makeDraft({ tuNgay: "09/11/2026", tuGio: "13:14", denNgay: "09/11/2026", denGio: "13:14" }), false, false, now);
    assert.equal(equalMinute.thoiGian, undefined);

    // Same date, 1 minute later -> valid
    const nextMinute = utils.validateDraft(makeDraft({ tuNgay: "09/11/2026", tuGio: "13:13", denNgay: "09/11/2026", denGio: "13:14" }), false, false, now);
    assert.deepEqual(nextMinute, {});

    // 11/11 end date when starting 09/11 -> valid
    const nov11 = utils.validateDraft(makeDraft({ tuNgay: "09/11/2026", tuGio: "13:13", denNgay: "11/11/2026", denGio: "00:00" }), false, false, now);
    assert.deepEqual(nov11, {});
  });
}
