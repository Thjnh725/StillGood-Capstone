const http = require('http');
const { execSync } = require('child_process');

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: 5099,
        path: path,
        method: method,
        headers: {
          'Content-Type': 'application/json',
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      },
      (res) => {
        let buf = '';
        res.on('data', (d) => (buf += d));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(buf);
          } catch {
            // raw text
          }
          resolve({ status: res.statusCode, body: json || buf });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function sql(query) {
  const clean = query.replace(/[\r\n]+/g, ' ').trim();
  const out = execSync(`sqlcmd -S localhost -d StillGoodLocal -E -b -f 65001 -Q "SET NOCOUNT ON; ${clean}"`, {
    encoding: 'utf8',
  });
  return out.trim();
}

async function run() {
  console.log('=== Phase 4.1: Payment Hardening & Verification Suite ===');

  // [1] Authentication
  const login2 = await request('POST', '/api/auth/login?role=buyer', { username: 'buyer2', password: 'StillGood@123' });
  const token2 = login2.body.accessToken;
  const login1 = await request('POST', '/api/auth/login?role=buyer', { username: 'buyer1', password: 'StillGood@123' });
  const token1 = login1.body.accessToken;

  if (!token2 || !token1) {
    throw new Error('Authentication failed for test buyers');
  }
  console.log('[1] Logged in Buyer 2 (ID: 2) and Buyer 1 (ID: 1) PASS');

  // [2] Set up cart for Buyer 2: lot 2659 (Store 12)
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 2 }, token2);
  console.log('[2] Prepared cart item (Lot 2659, Store 12) for Buyer 2 PASS');

  // [3] CHECKOUT IDEMPOTENCY TESTING
  const idempotencyKey = 'IDEMP-41-' + Date.now();
  const baseCheckoutPayload = {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'CASH',
    maLoList: [2659],
    maYeuCauThanhToan: idempotencyKey,
  };

  // 3.1 Initial Checkout
  const initialRes = await request('POST', '/api/orders/checkout', baseCheckoutPayload, token2);
  if (initialRes.status !== 200 || !initialRes.body?.maNhomDonHang) {
    throw new Error('Initial checkout failed: ' + JSON.stringify(initialRes.body));
  }
  const groupId = initialRes.body.maNhomDonHang;
  console.log('[3.1] Initial Checkout Success - GroupId:', groupId, 'PASS');

  // 3.2 Retry with IDENTICAL key and IDENTICAL payload (network timeout / double click)
  const retryRes = await request('POST', '/api/orders/checkout', baseCheckoutPayload, token2);
  const isIdempotentSuccess = retryRes.status === 200 &&
    retryRes.body?.maNhomDonHang === groupId &&
    retryRes.body?.daXuLyTruoc === true;
  if (!isIdempotentSuccess) {
    throw new Error('Idempotent retry failed: ' + JSON.stringify(retryRes.body));
  }
  console.log('[3.2] Retry identical key & payload returns existing order with daXuLyTruoc = true PASS');

  // 3.3 Conflict: Same key but altered Payment Method
  const conflictMethodRes = await request('POST', '/api/orders/checkout', {
    ...baseCheckoutPayload,
    phuongThucThanhToan: 'WALLET',
  }, token2);
  if (conflictMethodRes.status !== 409) {
    throw new Error('Expected 409 for same key with different payment method, got: ' + conflictMethodRes.status);
  }
  console.log('[3.3] Same key with different payment method rejected with 409 Conflict PASS');

  // 3.4 Conflict: Same key but altered Payload Content (different voucher or address)
  const conflictPayloadRes = await request('POST', '/api/orders/checkout', {
    ...baseCheckoutPayload,
    maKhuyenMaiSan: 'ALTERED_VOUCHER_CODE',
  }, token2);
  if (conflictPayloadRes.status !== 409) {
    throw new Error('Expected 409 for same key with altered payload content, got: ' + conflictPayloadRes.status);
  }
  console.log('[3.4] Same key with altered payload fingerprint rejected with 409 Conflict PASS');

  // 3.5 Collision: Buyer 1 attempts to use Buyer 2's key
  const crossBuyerRes = await request('POST', '/api/orders/checkout', baseCheckoutPayload, token1);
  if (crossBuyerRes.status !== 409) {
    throw new Error('Expected 409 for cross-buyer idempotency key collision, got: ' + crossBuyerRes.status);
  }
  console.log('[3.5] Cross-buyer idempotency key collision rejected with 409 Conflict PASS');

  // [4] MOCK PAYMENT SECURITY
  // 4.1 IDOR Protection: Buyer 1 tries to simulate Buyer 2's order
  const idorRes = await request('POST', '/api/payments/mock-simulate', {
    maNhomDonHang: groupId,
    action: 'DEMO_CANCELLED',
  }, token1);
  if (idorRes.status !== 403) {
    throw new Error('Expected 403 Forbidden for cross-buyer mock simulation, got: ' + idorRes.status);
  }
  console.log('[4.1] Cross-buyer mock simulation blocked with 403 Forbidden PASS');

  // 4.2 Legitimate simulation by owner (Buyer 2)
  const ownerSimRes = await request('POST', '/api/payments/mock-simulate', {
    maNhomDonHang: groupId,
    action: 'DEMO_SUCCESS',
  }, token2);
  if (ownerSimRes.status !== 200) {
    throw new Error('Expected 200 for owner mock simulation, got: ' + ownerSimRes.status);
  }
  console.log('[4.2] Order owner mock simulation successful: 200 OK PASS');

  // [5] BUYER WALLET INTEGRATION & TESTS
  // 5.1 Test wallet credit (dev database StillGoodLocal)
  const testCredit = 300000;
  sql(`
    IF NOT EXISTS (SELECT 1 FROM dbo.ViNguoiMua WHERE MaNguoiMua = 2)
      INSERT INTO dbo.ViNguoiMua (MaNguoiMua, SoDu, CapNhatLuc) VALUES (2, ${testCredit}, SYSUTCDATETIME());
    ELSE
      UPDATE dbo.ViNguoiMua SET SoDu = ${testCredit}, CapNhatLuc = SYSUTCDATETIME() WHERE MaNguoiMua = 2;
  `);

  const walletQueryRes = await request('GET', '/api/buyer-wallet', null, token2);
  if (walletQueryRes.status !== 200 || walletQueryRes.body?.soDu < testCredit) {
    throw new Error('Buyer wallet query failed: ' + JSON.stringify(walletQueryRes.body));
  }
  console.log('[5.1] Buyer 2 Wallet balance queried and verified (soDu:', walletQueryRes.body.soDu, ') PASS');

  // 5.2 Checkout using StillGood Wallet with sufficient balance
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const walletCheckoutKey = 'WALLET-OK-' + Date.now();
  const walletOrderRes = await request('POST', '/api/orders/checkout', {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    maYeuCauThanhToan: walletCheckoutKey,
  }, token2);

  if (walletOrderRes.status !== 200 || !walletOrderRes.body?.maNhomDonHang) {
    throw new Error('Wallet checkout failed: ' + JSON.stringify(walletOrderRes.body));
  }
  const walletGroupId = walletOrderRes.body.maNhomDonHang;
  const balanceRemaining = walletOrderRes.body.soDuVi;
  console.log('[5.2] Wallet checkout success - GroupId:', walletGroupId, 'Balance remaining:', balanceRemaining, 'PASS');

  // 5.3 Verify Ledger entry in dbo.SoCaiViNguoiMua
  const ledgerCount = sql(`SELECT COUNT(1) FROM dbo.SoCaiViNguoiMua WHERE MaNhomDonHang = '${walletGroupId}' AND LoaiBut = 'THANH_TOAN_DON_HANG'`);
  if (!ledgerCount.includes('1')) {
    throw new Error('Missing ledger entry in dbo.SoCaiViNguoiMua for wallet order');
  }
  console.log('[5.3] Wallet Ledger entry in dbo.SoCaiViNguoiMua verified PASS');

  // 5.4 Test insufficient balance rejection
  // Drain balance to 0
  sql(`UPDATE dbo.ViNguoiMua SET SoDu = 0, CapNhatLuc = SYSUTCDATETIME() WHERE MaNguoiMua = 2`);
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);

  const brokeOrderRes = await request('POST', '/api/orders/checkout', {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    maYeuCauThanhToan: 'WALLET-BROKE-' + Date.now(),
  }, token2);

  if (brokeOrderRes.status !== 409) {
    throw new Error('Expected 409 WALLET_INSUFFICIENT, got: ' + brokeOrderRes.status);
  }
  console.log('[5.4] Insufficient wallet balance rejected with 409 WALLET_INSUFFICIENT PASS');

  console.log('=== All Phase 4.1 Verification Checks PASSED! ===');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
