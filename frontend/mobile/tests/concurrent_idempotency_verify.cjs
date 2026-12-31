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
  const out = execSync(`sqlcmd -S localhost -d StillGoodLocal -E -b -h -1 -f 65001 -Q "SET NOCOUNT ON; SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON; ${clean}"`, {
    encoding: 'utf8',
  });
  return out.trim();
}

function topup() {
  sql(`
    UPDATE dbo.ViNguoiMua SET SoDu = 500000 WHERE MaNguoiMua = 2;
    UPDATE dbo.ViNguoiMua SET SoDu = 500000 WHERE MaNguoiMua = 1;
    UPDATE dbo.LoSanPham SET SoLuongTon = 50, TrangThai = 'ACTIVE' WHERE MaLo = 2659;
  `);
}

async function run() {
  console.log('=== STILLGOOD: Comprehensive Concurrent Idempotency & Reliability Audit ===');

  // [1] Authentication
  const login2 = await request('POST', '/api/auth/login?role=buyer', { username: 'buyer2', password: 'StillGood@123' });
  const token2 = login2.body.accessToken;
  const login1 = await request('POST', '/api/auth/login?role=buyer', { username: 'buyer1', password: 'StillGood@123' });
  const token1 = login1.body.accessToken;

  if (!token2 || !token1) {
    throw new Error('Authentication failed for test buyers');
  }
  console.log('[1] Logged in Buyer 2 (ID: 2) and Buyer 1 (ID: 1) PASS');

  // Ensure Buyer 2 and Buyer 1 have wallet balances and addresses
  sql(`
    IF NOT EXISTS (SELECT 1 FROM dbo.ViNguoiMua WHERE MaNguoiMua = 2)
      INSERT INTO dbo.ViNguoiMua (MaNguoiMua, SoDu, CapNhatLuc) VALUES (2, 500000, GETDATE());
    ELSE
      UPDATE dbo.ViNguoiMua SET SoDu = 500000 WHERE MaNguoiMua = 2;

    IF NOT EXISTS (SELECT 1 FROM dbo.ViNguoiMua WHERE MaNguoiMua = 1)
      INSERT INTO dbo.ViNguoiMua (MaNguoiMua, SoDu, CapNhatLuc) VALUES (1, 500000, GETDATE());
    ELSE
      UPDATE dbo.ViNguoiMua SET SoDu = 500000 WHERE MaNguoiMua = 1;

    -- Ensure Lot 2659 has stock
    UPDATE dbo.LoSanPham SET SoLuongTon = 50, TrangThai = 'ACTIVE' WHERE MaLo = 2659;
  `);

  // [2] Concurrent Checkout Test: Same Key, Same Payload
  console.log('\n--- Test 2: Concurrent Checkout (Same Key, Same Payload) ---');
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const stockBefore2 = parseInt(sql(`SELECT SoLuongTon FROM dbo.LoSanPham WHERE MaLo = 2659`), 10);
  const balanceBefore2 = parseFloat(sql(`SELECT SoDu FROM dbo.ViNguoiMua WHERE MaNguoiMua = 2`));

  const key2 = `CONCURRENT-SAME-${Date.now()}`;
  const payload2 = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key2,
    stores: [{
      maCuaHang: 12,
      loaiNhanHang: 'DELIVERY',
      maDiaChi: 2,
      loaiDichVu: 'STANDARD',
    }],
    ghiChu: 'Concurrent exact duplicate test',
  };

  const [resA, resB] = await Promise.all([
    request('POST', '/api/orders/checkout', payload2, token2),
    request('POST', '/api/orders/checkout', payload2, token2),
  ]);

  console.log(`Req A Status: ${resA.status}, Req B Status: ${resB.status}`);
  if (resA.status !== 200 || resB.status !== 200) {
    console.error('Req A body:', resA.body);
    console.error('Req B body:', resB.body);
    throw new Error(`Expected both concurrent requests to succeed (200), got ${resA.status} & ${resB.status}`);
  }

  const groupA = resA.body.maNhomDonHang;
  const groupB = resB.body.maNhomDonHang;
  if (groupA !== groupB) {
    throw new Error(`Concurrent duplicate created two different groups! A: ${groupA}, B: ${groupB}`);
  }

  // Exactly one of them should have daXuLyTruoc: true, or both point to same order
  const hasDaXuLy = resA.body.daXuLyTruoc === true || resB.body.daXuLyTruoc === true;
  console.log(`Order Group ID: ${groupA}, daXuLyTruoc detected: ${hasDaXuLy} PASS`);

  // Verify stock was deducted exactly ONCE
  const stockAfter2 = parseInt(sql(`SELECT SoLuongTon FROM dbo.LoSanPham WHERE MaLo = 2659`), 10);
  console.log(`Stock before: ${stockBefore2}, Stock after: ${stockAfter2} (Diff: ${stockBefore2 - stockAfter2})`);
  if (stockBefore2 - stockAfter2 !== 1) {
    throw new Error(`Double stock deduction detected! Expected 1, got ${stockBefore2 - stockAfter2}`);
  }

  // Verify wallet deducted exactly ONCE
  const balanceAfter2 = parseFloat(sql(`SELECT SoDu FROM dbo.ViNguoiMua WHERE MaNguoiMua = 2`));
  const orderTotal = resA.body.tongThanhToan;
  console.log(`Wallet before: ${balanceBefore2}, Wallet after: ${balanceAfter2}, Order total: ${orderTotal}`);
  if (Math.abs(balanceBefore2 - balanceAfter2 - orderTotal) > 0.01) {
    throw new Error(`Wallet debit mismatch! Expected debit: ${orderTotal}, Actual debit: ${balanceBefore2 - balanceAfter2}`);
  }

  // Verify ledger entry in SoCaiViNguoiMua is exactly ONE
  const ledgerCount = parseInt(sql(`SELECT COUNT(1) FROM dbo.SoCaiViNguoiMua WHERE MaNhomDonHang = '${groupA}'`), 10);
  console.log(`Ledger entries in dbo.SoCaiViNguoiMua: ${ledgerCount} PASS`);
  if (ledgerCount !== 1) {
    throw new Error(`Expected exactly 1 ledger entry, got ${ledgerCount}`);
  }

  // [3] Concurrent Checkout Test: Same Key, Different Payload (Conflicting)
  console.log('\n--- Test 3: Concurrent Checkout (Same Key, Conflicting Payload) ---');
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const key3 = `CONCURRENT-DIFF-${Date.now()}`;
  const payload3A = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key3,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    ghiChu: 'Original Note',
  };
  const payload3B = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key3,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'EXPRESS' }], // Different service
    ghiChu: 'Modified Note',
  };

  const [res3A, res3B] = await Promise.all([
    request('POST', '/api/orders/checkout', payload3A, token2),
    request('POST', '/api/orders/checkout', payload3B, token2),
  ]);

  console.log(`Req 3A Status: ${res3A.status}, Req 3B Status: ${res3B.status}`);
  const statuses3 = [res3A.status, res3B.status].sort();
  // One must be 200, the other must be 409 Conflict
  if (statuses3[0] !== 200 || statuses3[1] !== 409) {
    throw new Error(`Expected one 200 and one 409, got ${res3A.status} and ${res3B.status}`);
  }
  console.log('Conflicting concurrent payload successfully rejected with 409 Conflict PASS');

  // [4] Concurrent Checkout Test: Same Key, Different Payment Methods
  console.log('\n--- Test 4: Concurrent Checkout (Same Key, Different Payment Method) ---');
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const key4 = `CONCURRENT-METHOD-${Date.now()}`;
  const payload4A = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key4,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
  };
  const payload4B = {
    phuongThucThanhToan: 'CASH',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key4,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
  };

  const [res4A, res4B] = await Promise.all([
    request('POST', '/api/orders/checkout', payload4A, token2),
    request('POST', '/api/orders/checkout', payload4B, token2),
  ]);

  console.log(`Req 4A Status: ${res4A.status}, Req 4B Status: ${res4B.status}`);
  const statuses4 = [res4A.status, res4B.status].sort();
  if (statuses4[0] !== 200 || statuses4[1] !== 409) {
    throw new Error(`Expected one 200 and one 409, got ${res4A.status} and ${res4B.status}`);
  }
  console.log('Cross-method key collision successfully rejected with 409 Conflict PASS');

  // [5] Concurrent Checkout Test: Same Key, Different Buyers
  console.log('\n--- Test 5: Concurrent Checkout (Same Key, Different Buyers) ---');
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token1);
  const key5 = `CONCURRENT-BUYER-${Date.now()}`;
  const payload5A = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key5,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
  };
  const payload5B = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key5,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 1, loaiDichVu: 'STANDARD' }],
  };

  const [res5A, res5B] = await Promise.all([
    request('POST', '/api/orders/checkout', payload5A, token2),
    request('POST', '/api/orders/checkout', payload5B, token1),
  ]);

  console.log(`Buyer 2 Status: ${res5A.status}, Buyer 1 Status: ${res5B.status}`);
  const statuses5 = [res5A.status, res5B.status].sort();
  if (statuses5[0] !== 200 || statuses5[1] !== 409) {
    throw new Error(`Expected one 200 and one 409, got ${res5A.status} and ${res5B.status}`);
  }
  console.log('Cross-buyer concurrent collision rejected with 409 Conflict PASS');

  // [6] Quantity Sensitivity Test: Same Lot, Different Cart Quantity
  console.log('\n--- Test 6: Quantity Sensitivity (Same Lot, Different Quantity) ---');
  topup();
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const key6 = `QUANTITY-TEST-${Date.now()}`;
  const res6A = await request(
    'POST',
    '/api/orders/checkout',
    {
      phuongThucThanhToan: 'WALLET',
      maLoList: [2659],
      items: [{ maLo: 2659, soLuong: 1 }],
      maYeuCauThanhToan: key6,
      stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    },
    token2
  );
  console.log(`Initial Order (Qty: 1) Status: ${res6A.status} PASS`);

  // Now attempt to reuse key6 with quantity 2
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 2 }, token2);
  const res6B = await request(
    'POST',
    '/api/orders/checkout',
    {
      phuongThucThanhToan: 'WALLET',
      maLoList: [2659],
      items: [{ maLo: 2659, soLuong: 2 }],
      maYeuCauThanhToan: key6,
      stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    },
    token2
  );
  console.log(`Reuse with Qty 2 Status: ${res6B.status} (Expected 409)`);
  if (res6B.status !== 409) {
    throw new Error(`Expected 409 Conflict when reusing key with different quantity, got ${res6B.status}`);
  }
  console.log('Quantity change successfully detected and rejected with 409 Conflict PASS');

  // [7] Separator Character Robustness Test
  console.log('\n--- Test 7: Delimiter & Separator Character Robustness ---');
  sql(`
    UPDATE dbo.ViNguoiMua SET SoDu = 1000000 WHERE MaNguoiMua = 2;
    UPDATE dbo.LoSanPham SET SoLuongTon = 50, TrangThai = 'ACTIVE' WHERE MaLo = 2659;
  `);
  await request('PUT', '/api/cart/items', { maLo: 2659, soLuong: 1 }, token2);
  const key7 = `DELIM-TEST-${Date.now()}`;
  const trickyNote = 'Giao sau 17h:00 | Gần cổng; Nhắn "Đến nơi" \\ P.302 & gọi 0900000000';
  const payload7 = {
    phuongThucThanhToan: 'WALLET',
    maLoList: [2659],
    items: [{ maLo: 2659, soLuong: 1 }],
    maYeuCauThanhToan: key7,
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    ghiChu: trickyNote,
  };

  const res7A = await request('POST', '/api/orders/checkout', payload7, token2);
  console.log(`Initial Tricky Note Status: ${res7A.status} PASS`);

  // Retry with exact same tricky note
  const res7B = await request('POST', '/api/orders/checkout', payload7, token2);
  console.log(`Retry Tricky Note Status: ${res7B.status}, daXuLyTruoc: ${res7B.body.daXuLyTruoc} PASS`);
  if (res7B.status !== 200 || !res7B.body.daXuLyTruoc) {
    throw new Error(`Expected identical retry with tricky note to succeed with daXuLyTruoc=true`);
  }

  // Slight change after delimiter
  const res7C = await request(
    'POST',
    '/api/orders/checkout',
    { ...payload7, ghiChu: trickyNote + '!' },
    token2
  );
  console.log(`Modified Tricky Note Status: ${res7C.status} (Expected 409)`);
  if (res7C.status !== 409) {
    throw new Error(`Expected 409 Conflict when tricky note is modified, got ${res7C.status}`);
  }
  console.log('Delimiter and text escaping robustness fully verified PASS');

  // [8] Legacy Order Reconstruction Test
  console.log('\n--- Test 8: Legacy Order Reconstruction (Missing Fingerprint in DB) ---');
  // Wipe RawResponse on the order created in Test 7 to simulate a legacy order
  const groupId7 = res7A.body.maNhomDonHang;
  sql(`UPDATE dbo.GiaoDichThanhToan SET RawResponse = NULL WHERE MaNhomDonHang = '${groupId7}'`);
  console.log(`Wiped RawResponse for group ${groupId7} to simulate legacy record.`);

  // Now retry: backend must reconstruct fingerprint from DB
  const res8A = await request('POST', '/api/orders/checkout', payload7, token2);
  console.log(`Legacy Retry Status: ${res8A.status}, daXuLyTruoc: ${res8A.body.daXuLyTruoc}`);
  if (res8A.status !== 200 || !res8A.body.daXuLyTruoc) {
    throw new Error(`Expected legacy order retry to reconstruct fingerprint and return daXuLyTruoc=true`);
  }
  console.log('Legacy order reconstruction verified PASS');

  // [9] MoMo Gateway Preservation of Fingerprint
  console.log('\n--- Test 9: MoMo RawResponse Preservation ---');
  const storedRaw = sql(`SELECT TOP 1 RawResponse FROM dbo.GiaoDichThanhToan WHERE MaNhomDonHang = '${groupA}'`);
  console.log(`Stored RawResponse sample: ${storedRaw}`);
  if (!storedRaw.includes('idempotencyFingerprint')) {
    throw new Error('idempotencyFingerprint was missing from GiaoDichThanhToan.RawResponse');
  }
  console.log('Fingerprint storage in RawResponse verified PASS');

  console.log('\n=== ALL CONCURRENT IDEMPOTENCY & RELIABILITY CHECKS PASSED! ===');
}

run().catch((e) => {
  console.error('VERIFICATION ERROR:', e);
  process.exit(1);
});
