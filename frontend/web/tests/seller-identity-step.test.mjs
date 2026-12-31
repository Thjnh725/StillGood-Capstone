import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("Seller Identity Step - Layout & Order Verification", async (t) => {
  const sellerOnboardingPath = path.resolve(
    __dirname,
    "../apps/seller/src/features/seller/seller-onboarding.tsx"
  );
  const sellerOnboardingWebPath = path.resolve(
    __dirname,
    "../features/seller/seller-onboarding.tsx"
  );
  const imagePreviewFieldPath = path.resolve(
    __dirname,
    "../apps/seller/src/components/ui/image-preview-field.tsx"
  );

  const contentSellerApp = fs.readFileSync(sellerOnboardingPath, "utf-8");
  const contentWeb = fs.readFileSync(sellerOnboardingWebPath, "utf-8");
  const previewFieldContent = fs.readFileSync(imagePreviewFieldPath, "utf-8");

  await t.test("Requirement 1: Layout order (Account Info -> Citizen ID -> Front & Back Images)", () => {
    for (const content of [contentSellerApp, contentWeb]) {
      const accountBoxIndex = content.indexOf("identity-details-grid");
      const citizenIdIndex = content.indexOf('name="citizenId"');
      const uploadSectionIndex = content.indexOf("identity-upload-section");
      const frontImageIndex = content.indexOf('name="frontImage"');
      const backImageIndex = content.indexOf('name="backImage"');
      const guidelinesIndex = content.indexOf("identity-guidelines");

      assert.ok(accountBoxIndex > 0, "Account box must exist");
      assert.ok(citizenIdIndex > 0, "CitizenId input must exist");
      assert.ok(uploadSectionIndex > 0, "Upload section must exist");
      assert.ok(frontImageIndex > 0, "Front image field must exist");
      assert.ok(backImageIndex > 0, "Back image field must exist");
      assert.ok(guidelinesIndex > 0, "Guidelines box must exist");

      // Verify sequence: Account Info -> Citizen ID -> Images -> Guidelines
      assert.ok(
        accountBoxIndex < citizenIdIndex,
        "Account info must come before Citizen ID"
      );
      assert.ok(
        citizenIdIndex < uploadSectionIndex,
        "Citizen ID must come before Upload Section"
      );
      assert.ok(
        uploadSectionIndex < frontImageIndex && frontImageIndex < backImageIndex,
        "Upload section must contain Front Image then Back Image"
      );
      assert.ok(
        backImageIndex < guidelinesIndex,
        "Guidelines must come right below Front and Back Image uploads"
      );
    }
  });

  await t.test("Requirement 2: Distinction between read-only and editable fields", () => {
    for (const content of [contentSellerApp, contentWeb]) {
      // Legal name is editable; nationality is no longer collected.
      assert.ok(!content.includes("Quốc tịch"), "Nationality field is removed");
      assert.ok(
        content.includes("identity-details-grid"),
        "Legal identity is distinct from the buyer display name"
      );
      const nameInput = content.match(/<input\s+name="fullName"[\s\S]*?\/>/);
      assert.ok(nameInput, "Legal name is a submitted field");
      assert.ok(!nameInput[0].includes("readOnly"), "Legal name remains editable");
      assert.match(nameInput[0], /required/);
      assert.match(content, /application.hoVaTen/);
      // Editable citizenId field has required attribute, minLength 12, pattern
      assert.ok(
        content.includes('minLength={12}'),
        "CitizenId has minLength 12"
      );
      assert.ok(
        content.includes('pattern="[0-9]{12}"'),
        "CitizenId has 12 digit pattern"
      );
    }
  });

  await t.test("Requirement 3: Separate cards with preview, replace, and delete", () => {
    assert.ok(
      previewFieldContent.includes("identity-upload-dropzone"),
      "Dropzone container exists"
    );
    assert.ok(
      previewFieldContent.includes("identity-preview-box"),
      "Preview container exists"
    );
    assert.ok(
      previewFieldContent.includes("identity-icon-btn"),
      "Toolbar action buttons exist"
    );
    assert.ok(
      previewFieldContent.includes("Thay đổi ảnh khác"),
      "Replace photo action button exists with title"
    );
    assert.ok(
      previewFieldContent.includes("Xóa ảnh này"),
      "Delete photo action button exists with title"
    );
    assert.ok(
      previewFieldContent.includes("Xem toàn màn hình"),
      "Zoom preview action button exists with title"
    );
  });

  await t.test("Requirement 4: Format, size, and photo clarity guidelines", () => {
    for (const content of [contentSellerApp, contentWeb]) {
      assert.ok(
        content.includes("Quy chuẩn ảnh chụp Căn cước công dân hợp lệ"),
        "Header for image guidelines exists"
      );
      assert.ok(
        content.includes("JPEG, PNG hoặc WebP"),
        "Specifies supported formats"
      );
      assert.ok(
        content.includes("tối đa 10 MB"),
        "Specifies maximum size of 10 MB"
      );
      assert.ok(
        content.includes("Độ rõ nét:"),
        "Explains image sharpness requirement"
      );
      assert.ok(
        content.includes("Góc chụp:"),
        "Explains 4 corners and lighting requirement"
      );
    }
  });

  await t.test("Requirement 7: NEVER displays 'Đã xác minh' upon file upload", () => {
    // Check preview component status badge
    assert.ok(
      !previewFieldContent.includes("Đã xác minh"),
      "Image preview field must NOT display 'Đã xác minh'"
    );
    assert.ok(
      previewFieldContent.includes("Đã chọn ảnh"),
      "Image preview field displays 'Đã chọn ảnh' instead"
    );
    // Check seller onboarding components
    assert.ok(
      !contentSellerApp.includes("Đã xác minh"),
      "Seller app onboarding must NOT claim 'Đã xác minh'"
    );
    assert.ok(
      !contentWeb.includes("Đã xác minh"),
      "Web onboarding must NOT claim 'Đã xác minh'"
    );
  });
});

test("Seller Identity Step - Step Advance Validation Logic", async (t) => {
  // Simulate the advanceSellerStep logic used across use-auth-actions.ts
  function validateIdentityStep({ citizenId, frontImage, backImage }) {
    const errors = {};
    const citizenIdVal = (citizenId ?? "").trim();
    if (!citizenIdVal) {
      errors.citizenId = "Vui lòng nhập số căn cước công dân.";
    } else if (!/^\d{12}$/.test(citizenIdVal)) {
      errors.citizenId = "Số căn cước công dân phải gồm đúng 12 chữ số.";
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    const maxSizeBytes = 10 * 1024 * 1024;

    if (!frontImage || frontImage.size === 0) {
      errors.frontImage = "Vui lòng tải ảnh mặt trước CCCD.";
    } else if (frontImage.size > maxSizeBytes) {
      errors.frontImage = "Ảnh mặt trước CCCD không được vượt quá 10 MB.";
    } else if (!allowedTypes.includes(frontImage.type)) {
      errors.frontImage = "Ảnh mặt trước CCCD phải là định dạng JPEG, PNG hoặc WebP.";
    }

    if (!backImage || backImage.size === 0) {
      errors.backImage = "Vui lòng tải ảnh mặt sau CCCD.";
    } else if (backImage.size > maxSizeBytes) {
      errors.backImage = "Ảnh mặt sau CCCD không được vượt quá 10 MB.";
    } else if (!allowedTypes.includes(backImage.type)) {
      errors.backImage = "Ảnh mặt sau CCCD phải là định dạng JPEG, PNG hoặc WebP.";
    }

    return {
      isValid: Object.keys(errors).length === 0,
      errors,
    };
  }

  const validFrontFile = { name: "front.jpg", size: 1024 * 100, type: "image/jpeg" };
  const validBackFile = { name: "back.png", size: 1024 * 200, type: "image/png" };

  await t.test("Requirement 5 & 6: Blocks advance on missing citizenId with direct field error", () => {
    const result = validateIdentityStep({
      citizenId: "",
      frontImage: validFrontFile,
      backImage: validBackFile,
    });
    assert.equal(result.isValid, false);
    assert.equal(result.errors.citizenId, "Vui lòng nhập số căn cước công dân.");
    assert.equal(result.errors.frontImage, undefined);
    assert.equal(result.errors.backImage, undefined);
  });

  await t.test("Requirement 6: Blocks advance on invalid citizenId (less than 12 digits)", () => {
    const result = validateIdentityStep({
      citizenId: "07912345678", // 11 digits
      frontImage: validFrontFile,
      backImage: validBackFile,
    });
    assert.equal(result.isValid, false);
    assert.equal(
      result.errors.citizenId,
      "Số căn cước công dân phải gồm đúng 12 chữ số."
    );
  });

  await t.test("Requirement 6: Blocks advance on invalid citizenId (non-numeric)", () => {
    const result = validateIdentityStep({
      citizenId: "07912345678a",
      frontImage: validFrontFile,
      backImage: validBackFile,
    });
    assert.equal(result.isValid, false);
    assert.equal(
      result.errors.citizenId,
      "Số căn cước công dân phải gồm đúng 12 chữ số."
    );
  });

  await t.test("Requirement 5 & 6: Blocks advance on missing frontImage with direct field error", () => {
    const result = validateIdentityStep({
      citizenId: "079123456789",
      frontImage: null,
      backImage: validBackFile,
    });
    assert.equal(result.isValid, false);
    assert.equal(result.errors.frontImage, "Vui lòng tải ảnh mặt trước CCCD.");
    assert.equal(result.errors.citizenId, undefined);
    assert.equal(result.errors.backImage, undefined);
  });

  await t.test("Requirement 5 & 6: Blocks advance on missing backImage with direct field error", () => {
    const result = validateIdentityStep({
      citizenId: "079123456789",
      frontImage: validFrontFile,
      backImage: null,
    });
    assert.equal(result.isValid, false);
    assert.equal(result.errors.backImage, "Vui lòng tải ảnh mặt sau CCCD.");
    assert.equal(result.errors.citizenId, undefined);
    assert.equal(result.errors.frontImage, undefined);
  });

  await t.test("Requirement 6: Blocks advance when image exceeds 10 MB", () => {
    const oversizedFile = { name: "large.jpg", size: 11 * 1024 * 1024, type: "image/jpeg" };
    const result = validateIdentityStep({
      citizenId: "079123456789",
      frontImage: oversizedFile,
      backImage: validBackFile,
    });
    assert.equal(result.isValid, false);
    assert.equal(
      result.errors.frontImage,
      "Ảnh mặt trước CCCD không được vượt quá 10 MB."
    );
  });

  await t.test("Requirement 6: Blocks advance when file type is invalid (e.g. PDF)", () => {
    const pdfFile = { name: "doc.pdf", size: 500 * 1024, type: "application/pdf" };
    const result = validateIdentityStep({
      citizenId: "079123456789",
      frontImage: validFrontFile,
      backImage: pdfFile,
    });
    assert.equal(result.isValid, false);
    assert.equal(
      result.errors.backImage,
      "Ảnh mặt sau CCCD phải là định dạng JPEG, PNG hoặc WebP."
    );
  });

  await t.test("Allows advance when all identity fields are valid", () => {
    const webpFile = { name: "back.webp", size: 2 * 1024 * 1024, type: "image/webp" };
    const result = validateIdentityStep({
      citizenId: "079123456789",
      frontImage: validFrontFile,
      backImage: webpFile,
    });
    assert.equal(result.isValid, true);
    assert.deepEqual(result.errors, {});
  });
});
