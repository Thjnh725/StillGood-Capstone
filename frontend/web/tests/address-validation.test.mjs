import test from "node:test";
import assert from "node:assert/strict";
import {
  validateRecipientName,
  validatePhoneNumber,
  validateRecipientFields,
  VN_PHONE_REGEX,
} from "../lib/address-validation.ts";

test("Address recipient name validation - 6 mandatory test cases", async (t) => {
  await t.test("Case 1: Empty string returns required message", () => {
    assert.equal(validateRecipientName(""), "Vui lòng nhập tên người nhận.");
    assert.equal(validateRecipientName(null), "Vui lòng nhập tên người nhận.");
    assert.equal(validateRecipientName(undefined), "Vui lòng nhập tên người nhận.");
  });

  await t.test("Case 2: Whitespace-only string returns required message", () => {
    assert.equal(validateRecipientName("   "), "Vui lòng nhập tên người nhận.");
    assert.equal(validateRecipientName("\t\n  "), "Vui lòng nhập tên người nhận.");
  });

  await t.test("Case 3: Single character string returns too short message", () => {
    assert.equal(validateRecipientName("A"), "Tên người nhận phải có ít nhất 2 ký tự.");
    assert.equal(validateRecipientName(" V "), "Tên người nhận phải có ít nhất 2 ký tự.");
    assert.equal(validateRecipientName("Đ"), "Tên người nhận phải có ít nhất 2 ký tự.");
  });

  await t.test("Case 4: Vietnamese diacritics name is valid", () => {
    assert.equal(validateRecipientName("Nguyễn Văn An"), null);
    assert.equal(validateRecipientName("  Lê Thị Hòa  "), null);
    assert.equal(validateRecipientName("Vũ"), null); // exactly 2 unicode chars
    assert.equal(validateRecipientName("Đỗ Đạt"), null);
  });

  await t.test("Case 5: Multi-word name is valid", () => {
    assert.equal(validateRecipientName("Trần Thị Bích Ngọc"), null);
    assert.equal(validateRecipientName("Phạm Hoàng Anh Tuấn"), null);
  });

  await t.test("Case 6: Name exceeding 100 characters returns too long message", () => {
    const exactly100 = "A".repeat(100);
    assert.equal(validateRecipientName(exactly100), null);

    const string101 = "A".repeat(101);
    assert.equal(validateRecipientName(string101), "Tên người nhận không được vượt quá 100 ký tự.");

    const vietnamese101 = "Nguyễn ".repeat(14) + "Văn An"; // > 100 chars
    assert.equal(validateRecipientName(vietnamese101), "Tên người nhận không được vượt quá 100 ký tự.");
  });
});

test("Address phone number validation - 9 mandatory test cases", async (t) => {
  await t.test("Case 7: Empty string returns required message", () => {
    assert.equal(validatePhoneNumber(""), "Vui lòng nhập số điện thoại.");
    assert.equal(validatePhoneNumber(null), "Vui lòng nhập số điện thoại.");
    assert.equal(validatePhoneNumber("   "), "Vui lòng nhập số điện thoại.");
  });

  await t.test("Case 8: Less than 10 digits returns invalid format message", () => {
    assert.equal(validatePhoneNumber("091234567"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("090"), "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 9: More than 10 digits returns invalid format message", () => {
    assert.equal(validatePhoneNumber("09123456789"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("091234567890"), "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 10: Phone not starting with 0 returns invalid format message", () => {
    assert.equal(validatePhoneNumber("1912345678"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("8491234567"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("+849123456"), "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 11: Invalid network prefixes return invalid format message", () => {
    assert.equal(validatePhoneNumber("0112345678"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("0212345678"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("0412345678"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("0612345678"), "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 12: Phone containing letters returns invalid format message", () => {
    assert.equal(validatePhoneNumber("091234567a"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("090abc1234"), "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 13: Phone containing special characters returns invalid format message", () => {
    assert.equal(validatePhoneNumber("0912-345-678"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("0912.345.678"), "Số điện thoại không đúng định dạng Việt Nam.");
    assert.equal(validatePhoneNumber("0912 345 678"), "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 14: Valid mobile 09 prefix is accepted", () => {
    assert.equal(validatePhoneNumber("0912345678"), null);
    assert.equal(validatePhoneNumber("  0912345678  "), null); // trimmed
  });

  await t.test("Case 15: Valid mobile 03/05/07/08 prefixes are accepted", () => {
    assert.equal(validatePhoneNumber("0381234567"), null);
    assert.equal(validatePhoneNumber("0561234567"), null);
    assert.equal(validatePhoneNumber("0771234567"), null);
    assert.equal(validatePhoneNumber("0861234567"), null);
  });
});

test("Address save workflow validation - Cases 16-18", async (t) => {
  await t.test("Case 16: Empty form returns errors for both fields", () => {
    const errors = validateRecipientFields({ tenNguoiNhan: "", sdt: "" });
    assert.equal(errors.tenNguoiNhan, "Vui lòng nhập tên người nhận.");
    assert.equal(errors.sdt, "Vui lòng nhập số điện thoại.");
  });

  await t.test("Case 17: Single invalid field returns only that field's error", () => {
    const errNameOnly = validateRecipientFields({ tenNguoiNhan: "A", sdt: "0901234567" });
    assert.equal(errNameOnly.tenNguoiNhan, "Tên người nhận phải có ít nhất 2 ký tự.");
    assert.equal(errNameOnly.sdt, undefined);

    const errPhoneOnly = validateRecipientFields({ tenNguoiNhan: "Nguyễn Văn An", sdt: "123" });
    assert.equal(errPhoneOnly.tenNguoiNhan, undefined);
    assert.equal(errPhoneOnly.sdt, "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 18: Both fields valid returns empty errors map", () => {
    const errors = validateRecipientFields({
      tenNguoiNhan: "Nguyễn Văn An",
      sdt: "0901234567",
    });
    assert.deepEqual(errors, {});
  });
});
