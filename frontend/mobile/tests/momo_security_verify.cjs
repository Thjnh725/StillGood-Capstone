const crypto = require('crypto');
const http = require('http');
const { execSync } = require('child_process');

const path = require('path');
const fs = require('fs');

let localMoMo = {};
try {
  const cfgPath = path.resolve(__dirname, '../../../backend/api-v2/appsettings.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  localMoMo = cfg?.MoMoV2 || {};
} catch {}

const PARTNER_CODE = process.env.MOMO_PARTNER_CODE || localMoMo.PartnerCode || 'TEST_PARTNER';
const ACCESS_KEY = process.env.MOMO_ACCESS_KEY || localMoMo.AccessKey || 'test_access_key';
const SECRET_KEY = process.env.MOMO_SECRET_KEY || localMoMo.SecretKey || 'test_secret_key';

function hash(key, raw) {
  return crypto.createHmac('sha256', key).update(raw).digest('hex').toLowerCase();
}

function notificationRaw(accessKey, r) {
  return 'accessKey=' + accessKey +
    '&amount=' + r.amount +
    '&extraData=' + (r.extraData || '') +
    '&message=' + r.message +
    '&orderId=' + r.orderId +
    '&orderInfo=' + r.orderInfo +
    '&orderType=' + r.orderType +
    '&partnerCode=' + r.partnerCode +
    '&payType=' + r.payType +
    '&requestId=' + r.requestId +
    '&responseTime=' + r.responseTime +
    '&resultCode=' + r.resultCode +
    '&transId=' + r.transId;
}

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
  console.log('=== MoMo Webhook & Security Integration Test ===');
  const loginRes = await post('/api/auth/login?role=buyer', { username: 'buyer2', password: 'StillGood@123' });
  const token = loginRes.body.accessToken;

  // 1. Checkout MOMO
  await put('/api/cart/items', { maLo: 2659, soLuong: 1 }, token);
  const orderRes = await post('/api/orders/checkout', {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'MOMO',
    maYeuCauThanhToan: 'momo-ipn-full-' + Date.now()
  }, token);

  const groupId = orderRes.body.maNhomDonHang;
  const amount = orderRes.body.tongThanhToan;
  const subOrderId = orderRes.body.orders[0].maDonHang;

  console.log('[1] Created order group:', groupId, 'SubOrder:', subOrderId, 'Amount:', amount);

  // Retrieve requestId from SQL Server
  const queryCmd = `sqlcmd -S localhost -d StillGoodLocal -E -h -1 -W -Q "SET NOCOUNT ON; SELECT RTRIM(MaYeuCau) FROM dbo.GiaoDichThanhToan WHERE MaNhomDonHang = '${groupId}';"`;
  const rawSqlOut = execSync(queryCmd).toString();
  const reqIdMatch = rawSqlOut.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
  const reqId = reqIdMatch ? reqIdMatch[0] : rawSqlOut.trim();
  console.log('[2] Payment requestId from DB:', reqId);

  // 2. Test IPN with BAD SIGNATURE -> Expect 401
  const badIpn = {
    partnerCode: PARTNER_CODE,
    orderId: groupId,
    requestId: reqId,
    amount: amount,
    orderInfo: 'StillGood ' + groupId,
    orderType: 'momo_wallet',
    transId: 8881234567,
    resultCode: 0,
    message: 'Successful.',
    payType: 'qr',
    responseTime: Date.now(),
    extraData: '',
    signature: 'fake_tampered_signature'
  };
  const badRes = await post('/api/payments/momo-ipn', badIpn);
  console.log('[3] Bad signature IPN status:', badRes.status, badRes.status === 401 ? 'PASS' : 'FAIL');

  // 3. Test IPN with AMOUNT MISMATCH -> Expect 409
  const mismatchIpn = {
    partnerCode: PARTNER_CODE,
    orderId: groupId,
    requestId: reqId,
    amount: amount + 10000,
    orderInfo: 'StillGood ' + groupId,
    orderType: 'momo_wallet',
    transId: 8881234567,
    resultCode: 0,
    message: 'Successful.',
    payType: 'qr',
    responseTime: Date.now(),
    extraData: '',
    signature: ''
  };
  mismatchIpn.signature = hash(SECRET_KEY, notificationRaw(ACCESS_KEY, mismatchIpn));
  const mismatchRes = await post('/api/payments/momo-ipn', mismatchIpn);
  console.log('[4] Amount mismatch IPN status:', mismatchRes.status, mismatchRes.status === 409 ? 'PASS' : 'FAIL');

  // 4. Test Valid Signature with ResultCode 0 (SUCCESS) -> Expect 204
  const successIpn = {
    partnerCode: PARTNER_CODE,
    orderId: groupId,
    requestId: reqId,
    amount: amount,
    orderInfo: 'StillGood ' + groupId,
    orderType: 'momo_wallet',
    transId: 8881234567,
    resultCode: 0,
    message: 'Successful.',
    payType: 'qr',
    responseTime: Date.now(),
    extraData: '',
    signature: ''
  };
  successIpn.signature = hash(SECRET_KEY, notificationRaw(ACCESS_KEY, successIpn));
  const successRes = await post('/api/payments/momo-ipn', successIpn);
  console.log('[5] Success IPN status:', successRes.status, successRes.status === 204 ? 'PASS' : 'FAIL');

  // 5. Test Replay of SAME IPN (Idempotent Callback) -> Expect 204
  const replayRes = await post('/api/payments/momo-ipn', successIpn);
  console.log('[6] Replay same IPN status:', replayRes.status, replayRes.status === 204 ? 'PASS' : 'FAIL');

  // 6. Test Replay with DIFFERENT transId -> Expect 409
  const replayDiffIpn = { ...successIpn, transId: 9999999999 };
  replayDiffIpn.signature = hash(SECRET_KEY, notificationRaw(ACCESS_KEY, replayDiffIpn));
  const replayDiffRes = await post('/api/payments/momo-ipn', replayDiffIpn);
  console.log('[7] Replay with different transId status:', replayDiffRes.status, replayDiffRes.status === 409 ? 'PASS' : 'FAIL');

  // 7. Verify order in DB updated to PENDING_CONFIRMATION and PAID
  const orderAfter = await get('/api/orders/' + subOrderId, token);
  const o1 = orderAfter.body.order || orderAfter.body;
  console.log('[8] Order status after verified IPN:', o1.trangThaiDonHang, o1.trangThaiThanhToan,
    (o1.trangThaiDonHang === 'PENDING_CONFIRMATION' && o1.trangThaiThanhToan === 'PAID') ? 'PASS' : 'FAIL');

  // 8. Test IPN FAILURE (ResultCode 1006 - User declined) on a new order -> Expect Cancel + Stock restoration
  await put('/api/cart/items', { maLo: 2659, soLuong: 1 }, token);
  const orderRes2 = await post('/api/orders/checkout', {
    stores: [{ maCuaHang: 12, loaiNhanHang: 'DELIVERY', maDiaChi: 2, loaiDichVu: 'STANDARD' }],
    phuongThucThanhToan: 'MOMO',
    maYeuCauThanhToan: 'momo-ipn-fail-' + Date.now()
  }, token);

  const groupId2 = orderRes2.body.maNhomDonHang;
  const subOrderId2 = orderRes2.body.orders[0].maDonHang;
  const rawSqlOut2 = execSync(`sqlcmd -S localhost -d StillGoodLocal -E -h -1 -W -Q "SET NOCOUNT ON; SELECT RTRIM(MaYeuCau) FROM dbo.GiaoDichThanhToan WHERE MaNhomDonHang = '${groupId2}';"`)
    .toString();
  const reqIdMatch2 = rawSqlOut2.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
  const reqId2 = reqIdMatch2 ? reqIdMatch2[0] : rawSqlOut2.trim();

  const failIpn = {
    partnerCode: PARTNER_CODE,
    orderId: groupId2,
    requestId: reqId2,
    amount: orderRes2.body.tongThanhToan,
    orderInfo: 'StillGood ' + groupId2,
    orderType: 'momo_wallet',
    transId: 7771234567,
    resultCode: 1006,
    message: 'User rejected the transaction.',
    payType: 'qr',
    responseTime: Date.now(),
    extraData: '',
    signature: ''
  };
  failIpn.signature = hash(SECRET_KEY, notificationRaw(ACCESS_KEY, failIpn));
  const failRes = await post('/api/payments/momo-ipn', failIpn);
  console.log('[9] Decline IPN status:', failRes.status, failRes.status === 204 ? 'PASS' : 'FAIL');

  const orderAfterFail = await get('/api/orders/' + subOrderId2, token);
  const o2 = orderAfterFail.body.order || orderAfterFail.body;
  console.log('[10] Order status after decline IPN:', o2.trangThaiDonHang, o2.trangThaiThanhToan,
    (o2.trangThaiDonHang === 'CANCELLED' && o2.trangThaiThanhToan === 'FAILED') ? 'PASS' : 'FAIL');

  console.log('=== All MoMo Webhook & Security Checks Complete ===');
}

run().catch(console.error);
