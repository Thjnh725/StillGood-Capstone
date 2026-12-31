const http = require('http');

function post(path, body, token) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1',
      port: 5099,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        ...(token ? { 'Authorization': 'Bearer ' + token } : {})
      }
    }, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(buf) });
        } catch(e) {
          resolve({ status: res.statusCode, raw: buf });
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function put(path, body, token) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: '127.0.0.1',
      port: 5099,
      path: path,
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        ...(token ? { 'Authorization': 'Bearer ' + token } : {})
      }
    }, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(buf) });
        } catch(e) {
          resolve({ status: res.statusCode, raw: buf });
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function get(path, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 5099,
      path: path,
      method: 'GET',
      headers: token ? { 'Authorization': 'Bearer ' + token } : {}
    }, res => {
      let buf = '';
      res.on('data', d => buf += d);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(buf) });
        } catch(e) {
          resolve({ status: res.statusCode, raw: buf });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  console.log('=== Phase 4: Security & Reliability Verification Suite ===');

  // 1. Log in Buyer 2 and Buyer 1
  const login2 = await post('/api/auth/login?role=buyer', { username: 'buyer2', password: 'StillGood@123' });
  const token2 = login2.body.accessToken;
  const buyer2Id = login2.body.userId || 2;

  const login1 = await post('/api/auth/login?role=buyer', { username: 'buyer1', password: 'StillGood@123' });
  const token1 = login1.body.accessToken;

  console.log('[1] Logged in Buyer 2 (ID: ' + buyer2Id + ') and Buyer 1');

  // 2. Verify Buyer Wallet Endpoint (GET /api/buyer-wallet)
  const walletRes = await get('/api/buyer-wallet', token2);
  console.log('[2] GET /api/buyer-wallet status:', walletRes.status,
    'Balance:', walletRes.body.soDu,
    walletRes.status === 200 ? 'PASS' : 'FAIL');

  // 3. Test Checkout with CASH & Verify Idempotency Deduplication
  await put('/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const idempotencyKey = 'IDEMP-' + Date.now();

  const checkoutPayload = {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'CASH',
    maYeuCauThanhToan: idempotencyKey
  };

  const order1 = await post('/api/orders/checkout', checkoutPayload, token2);
  console.log('[3] First CASH Checkout status:', order1.status, 'GroupId:', order1.body.maNhomDonHang,
    order1.status === 200 ? 'PASS' : 'FAIL');

  // Retry with the EXACT SAME idempotency key (simulating network retry or double-click)
  const order2 = await post('/api/orders/checkout', checkoutPayload, token2);
  console.log('[4] Duplicate CASH Checkout retry status:', order2.status,
    'daXuLyTruoc:', order2.body.daXuLyTruoc,
    'Same GroupId:', order2.body.maNhomDonHang === order1.body.maNhomDonHang,
    (order2.status === 200 && order2.body.daXuLyTruoc === true && order2.body.maNhomDonHang === order1.body.maNhomDonHang) ? 'PASS' : 'FAIL');

  const buyer2GroupId = order1.body.maNhomDonHang;

  // 4. Test IDOR Security on MockSimulate:
  // Buyer 1 attempts to call mock-simulate on Buyer 2's order group -> Expect 403 Forbidden!
  const idorRes = await post('/api/payments/mock-simulate', {
    maNhomDonHang: buyer2GroupId,
    action: 'DEMO_CANCELLED'
  }, token1);
  console.log('[5] IDOR cross-buyer MockSimulate status:', idorRes.status, idorRes.body.message || idorRes.raw,
    idorRes.status === 403 ? 'PASS (Protected)' : 'FAIL (Vulnerable)');

  // 5. Test legitimate MockSimulate by order owner (Buyer 2)
  const validSimRes = await post('/api/payments/mock-simulate', {
    maNhomDonHang: buyer2GroupId,
    action: 'DEMO_SUCCESS'
  }, token2);
  console.log('[6] Owner MockSimulate status:', validSimRes.status,
    validSimRes.status === 200 ? 'PASS' : 'FAIL');

  // 6. Test Wallet Payment Insufficient Balance Protection:
  // Buyer 2 has 0 balance in wallet -> Expect 409 WALLET_INSUFFICIENT
  await put('/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const walletCheckout = await post('/api/orders/checkout', {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'WALLET',
    maYeuCauThanhToan: 'WALLET-INSUFF-' + Date.now()
  }, token2);

  console.log('[7] Wallet checkout with zero balance status:', walletCheckout.status,
    walletCheckout.body.message || walletCheckout.raw,
    walletCheckout.status === 409 ? 'PASS' : 'FAIL');

  console.log('=== Phase 4 Verification Completed ===');
}

run().catch(console.error);
