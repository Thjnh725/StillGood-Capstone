import test from "node:test";
import assert from "node:assert/strict";

const API_BASE = "http://127.0.0.1:5099";

async function loginBuyer() {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "buyer_an",
      password: "StillGood@2026",
    }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, "Login buyer should succeed");
  return data.accessToken;
}

test("Live Backend API validation - Cases 19 & 20", {
  skip: process.env.STILLGOOD_LIVE_API_TESTS !== "1" ? "Opt-in localhost integration: set STILLGOOD_LIVE_API_TESTS=1" : false,
}, async (t) => {
  let token;
  try {
    token = await loginBuyer();
  } catch (err) {
    t.skip("Live API at port 5099 is not responding to auth, skipping API tests");
    return;
  }

  await t.test("Case 19.1: POST with empty tenNguoiNhan fails with 422", async () => {
    const res = await fetch(`${API_BASE}/api/addresses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tenNguoiNhan: "   ",
        sdt: "0901234567",
        diaChi: "Hẻm 8 Đô Đốc Chấn, Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh",
        viDo: 10.803960,
        kinhDo: 106.629849,
      }),
    });
    assert.equal(res.status, 422);
    const data = await res.json();
    assert.ok(data.errors?.tenNguoiNhan);
    assert.equal(data.errors.tenNguoiNhan[0], "Vui lòng nhập tên người nhận.");
  });

  await t.test("Case 19.2: POST with 1-char tenNguoiNhan fails with 422", async () => {
    const res = await fetch(`${API_BASE}/api/addresses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tenNguoiNhan: "A",
        sdt: "0901234567",
        diaChi: "Hẻm 8 Đô Đốc Chấn, Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh",
        viDo: 10.803960,
        kinhDo: 106.629849,
      }),
    });
    assert.equal(res.status, 422);
    const data = await res.json();
    assert.ok(data.errors?.tenNguoiNhan);
    assert.equal(data.errors.tenNguoiNhan[0], "Tên người nhận phải có ít nhất 2 ký tự.");
  });

  await t.test("Case 19.3: POST with invalid phone prefix fails with 422", async () => {
    const res = await fetch(`${API_BASE}/api/addresses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tenNguoiNhan: "Nguyễn Văn An",
        sdt: "0123456789",
        diaChi: "Hẻm 8 Đô Đốc Chấn, Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh",
        viDo: 10.803960,
        kinhDo: 106.629849,
      }),
    });
    assert.equal(res.status, 422);
    const data = await res.json();
    assert.ok(data.errors?.sdt);
    assert.equal(data.errors.sdt[0], "Số điện thoại không đúng định dạng Việt Nam.");
  });

  await t.test("Case 19.4: POST with valid data succeeds with 201", async () => {
    const res = await fetch(`${API_BASE}/api/addresses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tenNguoiNhan: "Trần Thị Bích Ngọc",
        sdt: "0903000001",
        diaChi: "Hẻm 8 Đô Đốc Chấn, Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh",
        viDo: 10.803960,
        kinhDo: 106.629849,
        macDinh: false,
      }),
    });
    assert.equal(res.status, 201);
    const created = await res.json();
    assert.equal(created.tenNguoiNhan, "Trần Thị Bích Ngọc");
    assert.equal(created.sdt, "0903000001");

    const createdId = created.maDiaChi;

    // Case 20: PUT update existing address with invalid data
    const invalidPutRes = await fetch(`${API_BASE}/api/addresses/${createdId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tenNguoiNhan: "   ",
        sdt: "invalid-phone",
      }),
    });
    assert.equal(invalidPutRes.status, 422);
    const putErrors = await invalidPutRes.json();
    assert.ok(putErrors.errors?.tenNguoiNhan);
    assert.equal(putErrors.errors.tenNguoiNhan[0], "Vui lòng nhập tên người nhận.");
    assert.ok(putErrors.errors?.sdt);
    assert.equal(putErrors.errors.sdt[0], "Số điện thoại không đúng định dạng Việt Nam.");

    // Cleanup: delete the created test address
    await fetch(`${API_BASE}/api/addresses/${createdId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  });
});
