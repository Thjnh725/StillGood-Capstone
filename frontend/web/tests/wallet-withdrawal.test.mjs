import { test } from "node:test";
import assert from "node:assert/strict";
import { searchBanks, validateWithdrawal, withdrawalPayload, WITHDRAWAL_BANKS } from "../apps/seller/src/features/seller/withdrawal-utils.ts";

const valid = { amount: "200000", bank: "VCB", account: "00123456789", holder: "NGUYEN VAN D" };

test("accepts minimum withdrawal and exact available balance", () => {
  assert.deepEqual(validateWithdrawal(valid, 200000), {});
});

test("blocks missing, fractional, below-minimum and over-balance amounts", () => {
  for (const amount of ["", "199999", "200000.5", "NaN", "Infinity", "300001"]) {
    assert.ok(validateWithdrawal({ ...valid, amount }, 300000).amount, amount);
  }
});

test("requires a listed bank and a numeric account of valid length", () => {
  for (const bank of ["", "UNKNOWN"]) assert.ok(validateWithdrawal({ ...valid, bank }, 300000).bank);
  for (const account of ["", "12345", "12345678901234567890", "123abc456", "123 456"]) {
    assert.ok(validateWithdrawal({ ...valid, account }, 300000).account, account);
  }
});

test("requires a holder and accepts Vietnamese names", () => {
  for (const holder of ["", "   ", "123456", "-", "A".repeat(101)]) assert.ok(validateWithdrawal({ ...valid, holder }, 300000).holder);
  assert.equal(validateWithdrawal({ ...valid, holder: "Nguyễn Văn Đ" }, 300000).holder, undefined);
});

test("searches bank names and codes without case or spacing sensitivity", () => {
  assert.equal(searchBanks("vcb")[0].name, "Vietcombank");
  assert.equal(searchBanks("MB Bank")[0].code, "MB");
  assert.equal(searchBanks("TECHCOMBANK")[0].code, "TCB");
  assert.equal(searchBanks("no-such-bank").length, 0);
});

test("persists all recipient details in existing API field, preserving leading zeroes", () => {
  assert.deepEqual(withdrawalPayload({ ...valid, holder: "  nguyen   van d  " }), {
    soTien: 200000,
    taiKhoanNganHang: "Vietcombank (VCB) | 00123456789 | NGUYEN VAN D",
  });
  for (const bank of WITHDRAWAL_BANKS) {
    const draft = { ...valid, bank: bank.code, account: "1".repeat(19), holder: "A".repeat(100) };
    assert.ok(withdrawalPayload(draft).taiKhoanNganHang.length <= 200);
  }
});
