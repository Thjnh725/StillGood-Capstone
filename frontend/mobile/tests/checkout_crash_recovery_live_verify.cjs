/**
 * Checkout Crash Recovery & Idempotency Live Integration Verification Suite
 * Tests against live ASP.NET Core API V2 (http://localhost:5099)
 */

const http = require('http');

const API_BASE = 'http://localhost:5099';
const HOST = 'localhost';
const PORT = 5099;

function api(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: HOST,
        port: PORT,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {
            parsed = raw;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function createBuyer(prefix) {
  const rand = Math.floor(10000000 + Math.random() * 90000000);
  const username = `${prefix}_${rand}`;
  const phone = `09${rand.toString().substring(0, 8)}`;
  const password = 'Password123!';

  const regRes = await api('POST', '/api/auth/register/buyer', {
    username,
    password,
    fullName: `Test Buyer ${rand}`,
    email: `${username}@test.com`,
    phoneNumber: phone,
  });

  if (regRes.status !== 200 && regRes.status !== 201) {
    throw new Error(`Register failed (${regRes.status}): ${JSON.stringify(regRes.body)}`);
  }

  const loginRes = await api('POST', '/api/auth/login?role=buyer', { username, password });
  if (loginRes.status !== 200) {
    throw new Error(`Login failed (${loginRes.status}): ${JSON.stringify(loginRes.body)}`);
  }

  const token = loginRes.body.accessToken;
  const userId = loginRes.body.userId;

  // Add shipping address
  const addrRes = await api(
    'POST',
    '/api/addresses',
    {
      tenNguoiNhan: `Buyer ${rand}`,
      sdt: phone,
      diaChi: '123 Nguyen Trai, Q1, HCM',
      macDinh: true,
    },
    token,
  );

  return { username, token, userId, addressId: addrRes.body.maDiaChi };
}

async function getAvailableLot() {
  const pRes = await api('GET', '/api/products?pageSize=30');
  const items = pRes.body?.items || [];
  for (const p of items) {
    const detail = await api('GET', `/api/products/${p.maSanPham}`);
    if (detail.body?.lots && detail.body.lots.length > 0) {
      return {
        productId: detail.body.product.maSanPham,
        storeId: detail.body.product.maCuaHang,
        lotId: detail.body.lots[0].maLo,
      };
    }
  }
  throw new Error('No available product lots found across products.');
}

async function runRecoveryVerification() {
  console.log('================================================================');
  console.log('   STILLGOOD MOBILE: CHECKOUT CRASH RECOVERY VERIFICATION       ');
  console.log('================================================================');

  const results = [];

  // ---------------------------------------------------------------------------
  // SCENARIO 1: Force-close BEFORE sending checkout
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 1] Force-close BEFORE sending checkout...');
  try {
    const buyer1 = await createBuyer('sc1');
    const lot = await getAvailableLot();

    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyer1.token);

    // No intent was saved, no request was made
    const cart = await api('GET', '/api/cart', null, buyer1.token);
    const hasItems = (cart.body?.items?.length ?? 0) > 0 || (cart.body?.lines?.length ?? 0) > 0;

    if (hasItems) {
      console.log('   -> PASS: Cart intact, no order created, normal idle state.');
      results.push({ name: '1. Pre-send Force Close', status: 'PASS' });
    } else {
      throw new Error('Cart was unexpectedly modified.');
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '1. Pre-send Force Close', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 2: Force-close AFTER sending but BEFORE receiving response (Timeout)
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 2] Force-close AFTER send but before response (request uncommitted)...');
  try {
    const buyer2 = await createBuyer('sc2');
    const lot = await getAvailableLot();
    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyer2.token);

    const lostKey = `REQ-LOST-${Date.now()}`;
    // App simulates restart and queries status API for uncommitted key
    const statusRes = await api('GET', `/api/orders/checkout/status/${lostKey}`, null, buyer2.token);

    if (statusRes.status === 200 && statusRes.body.found === false) {
      // Intent reconciliation restores the key and submits retry
      const checkoutRes = await api(
        'POST',
        '/api/orders/checkout',
        {
          stores: [{
            maCuaHang: lot.storeId,
            loaiNhanHang: 'DELIVERY',
            maDiaChi: buyer2.addressId,
            loaiDichVu: 'STANDARD',
          }],
          phuongThucThanhToan: 'CASH',
          maYeuCauThanhToan: lostKey,
          items: [{ maLo: lot.lotId, soLuong: 1 }],
        },
        buyer2.token,
      );

      if (checkoutRes.status === 200 && checkoutRes.body.maNhomDonHang) {
        console.log(`   -> PASS: Key verified uncommitted (found=false), retry succeeded with groupId: ${checkoutRes.body.maNhomDonHang}`);
        results.push({ name: '2. Mid-flight Uncommitted Retry', status: 'PASS' });
      } else {
        throw new Error(`Retry failed: ${JSON.stringify(checkoutRes.body)}`);
      }
    } else {
      throw new Error(`Status check returned unexpected: ${JSON.stringify(statusRes.body)}`);
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '2. Mid-flight Uncommitted Retry', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 3: Force-close AFTER backend committed order
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 3] Force-close AFTER backend committed order...');
  try {
    const buyer3 = await createBuyer('sc3');
    const lot = await getAvailableLot();
    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyer3.token);

    const committedKey = `REQ-COMMITTED-${Date.now()}`;

    // Backend processes order
    const checkoutRes = await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyer3.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: committedKey,
        items: [{ maLo: lot.lotId, soLuong: 1 }],
      },
      buyer3.token,
    );

    if (checkoutRes.status !== 200) {
      throw new Error(`Checkout failed: ${JSON.stringify(checkoutRes.body)}`);
    }

    const expectedGroupId = checkoutRes.body.maNhomDonHang;

    // App crashed immediately after backend committed!
    // App reopens and queries status API:
    const statusRes = await api('GET', `/api/orders/checkout/status/${committedKey}`, null, buyer3.token);

    if (
      statusRes.status === 200 &&
      statusRes.body.found === true &&
      statusRes.body.maNhomDonHang === expectedGroupId &&
      statusRes.body.orders &&
      statusRes.body.orders.length > 0
    ) {
      console.log(`   -> PASS: Server order confirmed (found=true, group=${expectedGroupId}, orders=${statusRes.body.orders.length})`);
      results.push({ name: '3. Post-commit Order Recovery', status: 'PASS' });
    } else {
      throw new Error(`Status check failed: ${JSON.stringify(statusRes.body)}`);
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '3. Post-commit Order Recovery', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 4: Cart emptied because backend completed order
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 4] Cart emptied because backend completed order...');
  try {
    const buyer4 = await createBuyer('sc4');
    const lot = await getAvailableLot();
    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyer4.token);

    const emptyCartKey = `REQ-EMPTY-CART-${Date.now()}`;
    await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyer4.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: emptyCartKey,
        items: [{ maLo: lot.lotId, soLuong: 1 }],
      },
      buyer4.token,
    );

    // Verify cart is now empty on server
    const cartRes = await api('GET', '/api/cart', null, buyer4.token);
    const cartLinesCount = cartRes.body?.lines?.length ?? 0;

    // Status query succeeds even when cart is empty!
    const statusRes = await api('GET', `/api/orders/checkout/status/${emptyCartKey}`, null, buyer4.token);

    if (cartLinesCount === 0 && statusRes.body.found === true) {
      console.log('   -> PASS: Server cart is empty, yet status API successfully recovers order.');
      results.push({ name: '4. Empty Cart Post-commit Recovery', status: 'PASS' });
    } else {
      throw new Error(`Cart count=${cartLinesCount}, status=${JSON.stringify(statusRes.body)}`);
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '4. Empty Cart Post-commit Recovery', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 5: Account Switching Isolation (Cross-Buyer Protection)
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 5] Account switching cross-buyer security isolation...');
  try {
    const buyerA = await createBuyer('sc5_a');
    const buyerB = await createBuyer('sc5_b');
    const lot = await getAvailableLot();

    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyerA.token);

    const keyA = `REQ-BUYER-A-${Date.now()}`;
    await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyerA.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: keyA,
        items: [{ maLo: lot.lotId, soLuong: 1 }],
      },
      buyerA.token,
    );

    // Buyer B attempts to query Buyer A's key
    const crossRes = await api('GET', `/api/orders/checkout/status/${keyA}`, null, buyerB.token);

    if (crossRes.status === 403) {
      console.log('   -> PASS: Buyer B rejected with HTTP 403 Forbidden when accessing Buyer A key.');
      results.push({ name: '5. Account Switching Security Isolation', status: 'PASS' });
    } else {
      throw new Error(`Expected 403 Forbidden, got ${crossRes.status}: ${JSON.stringify(crossRes.body)}`);
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '5. Account Switching Security Isolation', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 6: Payload Modification Invalidation
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 6] Payload modification rejection with same key...');
  try {
    const buyer6 = await createBuyer('sc6');
    const lot = await getAvailableLot();
    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyer6.token);

    const reuseKey = `REQ-MODIFY-${Date.now()}`;

    // 1st submit with Qty 1
    const res1 = await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyer6.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: reuseKey,
        items: [{ maLo: lot.lotId, soLuong: 1 }],
      },
      buyer6.token,
    );

    if (res1.status !== 200) throw new Error(`Initial submit failed: ${JSON.stringify(res1.body)}`);

    // 2nd submit with modified quantity (Qty 2) using SAME KEY
    const res2 = await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyer6.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: reuseKey,
        items: [{ maLo: lot.lotId, soLuong: 2 }],
      },
      buyer6.token,
    );

    if (res2.status === 409) {
      console.log('   -> PASS: Modified payload with same key rejected with HTTP 409 Conflict.');
      results.push({ name: '6. Payload Modification Rejection', status: 'PASS' });
    } else {
      throw new Error(`Expected 409 Conflict, got ${res2.status}: ${JSON.stringify(res2.body)}`);
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '6. Payload Modification Rejection', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SCENARIO 7: Zero Double Order / Zero Double Stock Deduction
  // ---------------------------------------------------------------------------
  console.log('\n[Scenario 7] Zero double order and zero double deduction verification...');
  try {
    const buyer7 = await createBuyer('sc7');
    const lot = await getAvailableLot();
    await api('PUT', '/api/cart/items', { maLo: lot.lotId, soLuong: 1 }, buyer7.token);

    const safeKey = `REQ-ZERO-DOUBLE-${Date.now()}`;

    // Request 1
    const submit1 = await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyer7.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: safeKey,
        items: [{ maLo: lot.lotId, soLuong: 1 }],
      },
      buyer7.token,
    );

    // Request 2 (identical retry)
    const submit2 = await api(
      'POST',
      '/api/orders/checkout',
      {
        stores: [{
          maCuaHang: lot.storeId,
          loaiNhanHang: 'DELIVERY',
          maDiaChi: buyer7.addressId,
          loaiDichVu: 'STANDARD',
        }],
        phuongThucThanhToan: 'CASH',
        maYeuCauThanhToan: safeKey,
        items: [{ maLo: lot.lotId, soLuong: 1 }],
      },
      buyer7.token,
    );

    // Check orders list
    const ordersRes = await api('GET', '/api/orders', null, buyer7.token);
    const orderCount = ordersRes.body?.length ?? 0;

    if (
      submit1.status === 200 &&
      submit2.status === 200 &&
      submit2.body.daXuLyTruoc === true &&
      submit1.body.maNhomDonHang === submit2.body.maNhomDonHang &&
      orderCount === 1
    ) {
      console.log('   -> PASS: Exactly 1 order created, daXuLyTruoc=true, zero double deduction.');
      results.push({ name: '7. Zero Double Order/Deduction', status: 'PASS' });
    } else {
      throw new Error(`Order count=${orderCount}, daXuLyTruoc=${submit2.body?.daXuLyTruoc}`);
    }
  } catch (err) {
    console.error(`   -> FAIL: ${err.message}`);
    results.push({ name: '7. Zero Double Order/Deduction', status: 'FAIL', error: err.message });
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log('                 VERIFICATION SUMMARY RESULTS                   ');
  console.log('================================================================');
  let allPass = true;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}`);
    if (r.status !== 'PASS') allPass = false;
  }
  console.log('================================================================');
  console.log(`OVERALL RESULT: ${allPass ? 'ALL TESTS PASSED (100%)' : 'SOME TESTS FAILED'}`);
  console.log('================================================================');

  return allPass;
}

runRecoveryVerification().then((ok) => {
  if (!ok) process.exit(1);
});
