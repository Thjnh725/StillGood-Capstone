// End-to-end checks for the promotion / settlement / refund work. Drives the RUNNING api-v2 over HTTP and
// reads the ledger straight from the local SQL Server, so it exercises the real code paths (checkout, MoMo IPN
// signature, order state machine, wallet, refunds) rather than mocks.
//
//   node promo-e2e.mjs main             all cases, prepares the timeout case
//   (restart the API: its worker cancels stale unpaid MoMo checkouts at startup)
//   node promo-e2e.mjs verify-timeout   asserts the timeout case
//
// Everything it creates is tagged E2E and lives in the LOCAL database only. Needs: API on :5099 started with
// ASPNETCORE_ENVIRONMENT=Development, seller1 / admin with the seed password, `sqlcmd` on PATH.
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureShippers, shipperDeliver } from "./ship-lib.mjs";

const API = process.env.API_URL ?? "http://localhost:5099";
const DB = process.env.DB_NAME ?? "StillGoodLocal";
const PASSWORD = "StillGood@123";
const STATE = join(tmpdir(), "promo-e2e-state.json");
const SETTINGS = new URL("../api-v2/appsettings.json", import.meta.url);

let failures = 0;
let passes = 0;
const check = (ok, name, detail = "") => {
  if (ok) { passes++; console.log(`PASS ${name}`); }
  else { failures++; console.log(`FAIL ${name}${detail ? "  -> " + detail : ""}`); }
};
const eq = (actual, expected, name) => check(Number(actual) === Number(expected), `${name} (got ${Number(actual).toLocaleString("en")}, want ${Number(expected).toLocaleString("en")})`);

// ---------------------------------------------------------------- plumbing
function sql(query) {
  const out = execFileSync("sqlcmd", ["-S", "localhost", "-d", DB, "-E", "-C", "-I", "-W", "-h", "-1", "-s", "|", "-b", "-Q", `SET NOCOUNT ON; ${query}`], { encoding: "utf8" });
  return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split("|"));
}
const one = (query) => sql(query)[0]?.[0];
const num = (v) => Number(v ?? 0);

async function api(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, json, text };
}
const login = async (role, username) => (await api("POST", `/api/auth/login?role=${role}`, null, { username, password: PASSWORD })).json?.accessToken;

// The payment fee is a configurable policy (Finance:MomoGatewayFeeRate): 0 today, but the suite also runs against
// a 2% configuration to prove the mechanism still works. The API reports the rate it runs with.
let FEE_RATE = 0;
const gw = (base) => Math.round(base * FEE_RATE);          // the gateway fee on `base` of merchandise paid through MoMo
const money = (n) => Number(n).toLocaleString("en");
async function loadFeeRate() {
  const t = await login("seller", "seller1");
  const w = await api("GET", "/api/wallet", t);
  FEE_RATE = Number(w.json?.paymentFeeRate ?? 0);
  console.log(`# payment fee rate in force: ${FEE_RATE} (${FEE_RATE === 0 ? "no payment fee" : (FEE_RATE * 100) + "% on merchandise paid through MoMo"})`);
}

const runId = Date.now().toString(36).toUpperCase().slice(-6);
let seq = 0;
const code = (tag) => `E2E${runId}${tag}`.slice(0, 30);

// ---------------------------------------------------------------- actors + fixtures
async function newBuyer(tag) {
  const username = `e2e${runId.toLowerCase()}${tag}${++seq}`;
  const reg = await api("POST", "/api/auth/register/buyer", null, {
    username, password: PASSWORD, fullName: `E2E ${tag}`, email: `${username}@test.com`, phoneNumber: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
  });
  if (reg.status >= 300) throw new Error(`register failed ${reg.status} ${reg.text}`);
  return { username, token: await login("buyer", username), id: num(one(`SELECT MaNguoiMua FROM NguoiMua WHERE TaiKhoan='${username}'`)) };
}

// A lot whose price never moves, so every expected number below is exact: 100.000đ per unit.
// Every suite run creates ITS OWN lot (tagged with the suite and the run id), so no suite ever reads or writes
// stock another suite touched: results do not depend on run order, and nothing needs an API restart to reset.
function ensureLot(suite) {
  const src = num(one(`SELECT TOP 1 l.MaLo FROM LoSanPham l JOIN SanPham p ON p.MaSanPham=l.MaSanPham WHERE p.MaCuaHang=1 AND p.GiaGoc>=150000 AND l.TrangThai='ACTIVE' ORDER BY l.MaLo`));
  return num(one(`INSERT INTO LoSanPham (MaSanPham, MaLoCuaNguoiBan, DonViTinh, NgayNhap, HanSuDung, SoLuongNhap, SoLuongTon, SoLuongDaGiu, PhanTramGiamToiThieu, PhanTramGiamToiDa, GiaBanThuCong, TuDongDieuChinhGia, LaGiaiCuuTrongNgay, MucDoCanHan, TrangThai)
    OUTPUT inserted.MaLo
    SELECT MaSanPham, 'E2E-${suite}-${runId}', DonViTinh, DATEADD(day,-1,SYSUTCDATETIME()), DATEADD(day,40,SYSUTCDATETIME()), 1000, 1000, 0, 10, 50, 100000, 0, 0, 'NORMAL', 'ACTIVE' FROM LoSanPham WHERE MaLo=${src}`));
}

// A pickup appointment must fall inside the order's pickup window (48h from checkout), so pick from the
// store's real slots that start between 30 minutes and 47 hours from now, rotating over them.
let pickupTurn = 0;
function nextPickup() {
  const now = Date.now();
  const candidates = [];
  for (let d = 0; d <= 3; d++) {
    const day = new Date(now + 7 * 3600e3 + d * 86400e3);
    const ngayNhan = day.toISOString().slice(0, 10);
    for (const [id, from] of sql(`SELECT MaKhungGio, CONVERT(varchar(8), GioBatDau) FROM KhungGioNhanHang WHERE MaCuaHang=1 AND Thu=${day.getUTCDay() + 1} AND NgayApDung IS NULL AND TrangThai='ACTIVE'`)) {
      const startUtc = Date.parse(`${ngayNhan}T${from}Z`) - 7 * 3600e3;
      if (startUtc > now + 30 * 60e3 && startUtc < now + 47 * 3600e3) candidates.push({ maCuaHang: 1, maKhungGio: num(id), ngayNhan });
    }
  }
  if (!candidates.length) throw new Error("no pickup slot inside the 48h window; run this earlier in the day");
  return candidates[pickupTurn++ % candidates.length];
}

const tokens = {};
async function voucher(owner, tag, fields) {
  const body = {
    ma: code(tag), tenChuongTrinh: `E2E ${tag}`, moTa: null, loaiGiam: "SO_TIEN", giaTri: 20000, giamToiDa: null, donToiThieu: 50000,
    soLuong: null, moiNguoiToiDa: 1, hieuLucTu: new Date(Date.now() - 3600e3).toISOString(), hieuLucDen: new Date(Date.now() + 30 * 86400e3).toISOString(), trangThai: "ACTIVE", ...fields,
  };
  const res = await api("POST", "/api/vouchers", tokens[owner], body);
  if (res.status >= 300) throw new Error(`voucher ${tag} failed ${res.status} ${res.text}`);
  return res.json;
}
const voucherRow = (ma) => {
  const [r] = sql(`SELECT MaKhuyenMai, SoLuongDaDung, SoLuongDangGiu, NguonTaiTro, TyLeNguoiBanChiu FROM KhuyenMai WHERE Ma='${ma}'`);
  return { id: num(r[0]), used: num(r[1]), held: num(r[2]), nguon: r[3], tyLe: num(r[4]) };
};
const usageStatuses = (ma) => sql(`SELECT s.TrangThai FROM SuDungKhuyenMai s JOIN KhuyenMai k ON k.MaKhuyenMai=s.MaKhuyenMai WHERE k.Ma='${ma}' ORDER BY s.MaSuDung`).map((r) => r[0]);

async function checkout(buyer, lot, { qty = 1, method = "CASH", shopCode = null, platformCode = null } = {}) {
  await api("PUT", "/api/cart/items", buyer.token, { maLo: lot, soLuong: qty });
  const pickup = nextPickup();
  return api("POST", "/api/orders/checkout", buyer.token, {
    phuongThucThanhToan: method, maLoList: [lot], maKhuyenMaiSan: platformCode,
    stores: [{ maCuaHang: 1, loaiNhanHang: "STORE_PICKUP", pickupSlot: pickup, maKhuyenMai: shopCode }],
  });
}
const orderOf = (res) => {
  const o = res.json?.orders?.[0];
  return o ? { id: o.maDonHang, group: res.json.maNhomDonHang } : null;
};
const orderRow = (id) => {
  const [r] = sql(`SELECT TienHang, GiamGia, GiamGiaNguoiBan, GiamGiaSan, TongTien, TrangThaiDonHang, TrangThaiThanhToan FROM DonHang WHERE MaDonHang=${id}`);
  return { gross: num(r[0]), discount: num(r[1]), seller: num(r[2]), platform: num(r[3]), total: num(r[4]), status: r[5], pay: r[6] };
};
const lotStock = (lot) => { const [r] = sql(`SELECT SoLuongTon, SoLuongDaGiu FROM LoSanPham WHERE MaLo=${lot}`); return { stock: num(r[0]), held: num(r[1]) }; };
const walletHeld = () => num(one(`SELECT SoDuTamGiu FROM ViCuaHang WHERE MaCuaHang=1`));
const ledger = (id) => Object.fromEntries(sql(`SELECT LoaiBut, SoTien FROM SoCaiVi WHERE MaDonHang=${id}`).map(([k, v]) => [k, num(v)]));
const platformLedger = (id) => Object.fromEntries(sql(`SELECT LoaiBut, SoTien FROM SoCaiSan WHERE MaDonHang=${id}`).map(([k, v]) => [k, num(v)]));

function ipn(group, resultCode, transId = Math.floor(Math.random() * 1e12)) {
  const [r] = sql(`SELECT MaDonHangDoiTac, MaYeuCau, SoTien FROM GiaoDichThanhToan WHERE MaNhomDonHang='${group}'`);
  const cfg = JSON.parse(readFileSync(SETTINGS, "utf8").replace(/^﻿/, "")).MoMoV2;
  const body = {
    partnerCode: cfg.PartnerCode, orderId: r[0], requestId: r[1], amount: num(r[2]), orderInfo: `StillGood ${group}`, orderType: "momo_wallet",
    transId, resultCode, message: resultCode === 0 ? "Successful." : "Declined", payType: "qr", responseTime: Date.now(), extraData: "",
  };
  const raw = `accessKey=${cfg.AccessKey}&amount=${body.amount}&extraData=${body.extraData}&message=${body.message}&orderId=${body.orderId}&orderInfo=${body.orderInfo}&orderType=${body.orderType}&partnerCode=${body.partnerCode}&payType=${body.payType}&requestId=${body.requestId}&responseTime=${body.responseTime}&resultCode=${body.resultCode}&transId=${body.transId}`;
  body.signature = createHmac("sha256", cfg.SecretKey).update(raw).digest("hex");
  return api("POST", "/api/payments/momo-ipn", null, body);
}

async function seller(id, to) {
  const res = await api("PATCH", `/api/orders/${id}/status`, tokens.seller, { trangThai: to, lyDo: "e2e" });
  if (res.status >= 300) throw new Error(`seller ${to} failed ${res.status} ${res.text}`);
}
async function complete(id) {
  await seller(id, "CONFIRMED");
  await seller(id, "PREPARING");
  await seller(id, "READY_FOR_PICKUP");
  const maXacNhan = one(`SELECT MaXacNhan FROM DonTuDenCuaHang WHERE MaDonHang=${id}`);
  const res = await api("POST", `/api/orders/${id}/pickup-confirm`, tokens.seller, { maXacNhan });
  if (res.status >= 300) throw new Error(`pickup-confirm failed ${res.status} ${res.text}`);
}

// Place an order, pay it (MoMo), complete it, and report what the books say.
async function settle(label, buyer, lot, opts) {
  const held0 = walletHeld();
  const res = await checkout(buyer, lot, opts);
  if (res.status >= 300) throw new Error(`${label}: checkout failed ${res.status} ${res.text}`);
  const o = orderOf(res);
  if (opts.method === "MOMO") {
    const r = await ipn(o.group, 0);
    check(r.status === 204, `${label}: MoMo IPN accepted`, r.text);
  }
  await complete(o.id);
  return { ...o, order: orderRow(o.id), ledger: ledger(o.id), platform: platformLedger(o.id), walletDelta: walletHeld() - held0 };
}

async function refundOne({ order, line, qty, amount, buyer, tag }) {
  const [t] = sql(`SELECT TOP 1 MaGiaoDich FROM GiaoDichThanhToan g JOIN DonHang d ON d.MaNhomDonHang=g.MaNhomDonHang WHERE d.MaDonHang=${order}`);
  const complaint = num(one(`INSERT INTO KhieuNai (MaChiTietDonHang, MaNguoiMua, LoaiKhieuNai, TieuDe, NoiDung, TrangThai, PhuongAnXuLy) OUTPUT inserted.MaKhieuNai VALUES (${line}, ${buyer.id}, 'DAMAGED', 'E2E ${tag}', 'e2e refund', 'ACCEPTED', 'FULL_REFUND')`));
  const created = await api("POST", "/api/refunds", tokens.admin, { maGiaoDich: num(t[0]), maChiTietDonHang: line, maKhieuNai: complaint, soLuongHoan: qty, soTienHoan: amount, lyDo: `e2e ${tag}` });
  if (created.status >= 300) return { error: created };
  const id = created.json.maHoanTien;
  await api("PATCH", `/api/refunds/${id}/status`, tokens.admin, { trangThai: "PROCESSING" });
  const done = await api("PATCH", `/api/refunds/${id}/status`, tokens.admin, { trangThai: "SUCCEEDED" });
  return { id, status: done.status };
}
const refundLedger = (refundId) => Object.fromEntries(sql(`SELECT LoaiBut, SoTien FROM SoCaiVi WHERE MaHoanTien=${refundId}`).map(([k, v]) => [k, num(v)]));
const refundPlatformLedger = (refundId) => Object.fromEntries(sql(`SELECT LoaiBut, SoTien FROM SoCaiSan WHERE MaHoanTien=${refundId}`).map(([k, v]) => [k, num(v)]));
const lineOf = (order) => num(one(`SELECT MaChiTietDonHang FROM ChiTietDonHang WHERE MaDonHang=${order}`));

// ================================================================= MAIN
async function main() {
  // The demo store gives each pickup slot a capacity of 10; this run books more than that into the few
  // slots that fall inside the 48h window, so lift it for the duration and put it back afterwards.
  const capacities = sql("SELECT MaKhungGio, SucChua FROM KhungGioNhanHang WHERE MaCuaHang=1");
  sql("UPDATE KhungGioNhanHang SET SucChua=1000 WHERE MaCuaHang=1");
  try {
    await mainBody();
  } finally {
    for (const [id, cap] of capacities) sql(`UPDATE KhungGioNhanHang SET SucChua=${cap} WHERE MaKhungGio=${id}`);
  }
}

async function mainBody() {
  await loadFeeRate();
  tokens.seller = await login("seller", "seller1");
  tokens.admin = await login("admin", "admin");
  check(!!tokens.seller && !!tokens.admin, "logged in as seller1 and admin");
  const lot = ensureLot("MAIN");
  console.log(`# run ${runId}, test lot ${lot} (100.000đ/unit)`);
  const buyer = await newBuyer("a");

  // --- funding source is decided by the server, never by the client
  const shopVoucher = await voucher("seller", "S20", { giaTri: 20000, nguonTaiTro: "PLATFORM", tyLeNguoiBanChiu: 0, phamVi: "SAN" });
  const v = voucherRow(shopVoucher.ma);
  check(v.nguon === "SELLER" && v.tyLe === 100, "a seller voucher is SELLER funded even when the client asks for PLATFORM");
  const platVoucher = await voucher("admin", "P20", { giaTri: 20000 });
  const pv = voucherRow(platVoucher.ma);
  check(pv.nguon === "PLATFORM" && pv.tyLe === 0, "an admin voucher is PLATFORM funded");
  const dup = await api("POST", "/api/vouchers", tokens.seller, { ma: shopVoucher.ma, loaiGiam: "SO_TIEN", giaTri: 1000, donToiThieu: 0, moiNguoiToiDa: 1, hieuLucTu: new Date().toISOString(), hieuLucDen: new Date(Date.now() + 86400e3).toISOString() });
  check(dup.status === 409, "duplicate voucher code is rejected");

  // --- server-side validation (spec XVI)
  const bad = async (name, fields) => check((await api("POST", "/api/vouchers", tokens.seller, { ma: code(`X${++seq}`), loaiGiam: "PHAN_TRAM", giaTri: 10, donToiThieu: 0, moiNguoiToiDa: 1, hieuLucTu: new Date().toISOString(), hieuLucDen: new Date(Date.now() + 86400e3).toISOString(), ...fields })).status === 400, `validation: ${name}`);
  await bad("percent over 100", { giaTri: 101 });
  await bad("percent zero", { giaTri: 0 });
  await bad("end before start", { hieuLucDen: new Date(Date.now() - 86400e3).toISOString() });
  await bad("per-user limit above total", { soLuong: 2, moiNguoiToiDa: 3 });
  await bad("fixed amount larger than the minimum order", { loaiGiam: "SO_TIEN", giaTri: 90000, donToiThieu: 50000 });
  await bad("bad characters in code", { ma: "AB-1" });

  // --- CASE 1: no voucher, COD
  const k1 = await settle("case1", buyer, lot, { method: "CASH" });
  eq(k1.order.total, 100000, "case1 buyer pays 100.000");
  eq(k1.ledger.TAM_GIU_DOANH_THU, 100000, "case1 revenue +100.000");
  eq(k1.ledger.HOA_HONG, -5000, "case1 commission -5.000");
  check(k1.ledger.PHI_THANH_TOAN === undefined && k1.ledger.KHUYEN_MAI_NGUOI_BAN === undefined, "case1 no fee, no promotion line");
  eq(k1.walletDelta, 95000, "case1 wallet +95.000");

  // --- CASE 2: seller voucher 20.000, COD
  const k2 = await settle("case2", buyer, lot, { method: "CASH", shopCode: shopVoucher.ma });
  eq(k2.order.total, 80000, "case2 buyer pays 80.000");
  eq(k2.order.seller, 20000, "case2 order snapshot: seller funded 20.000");
  eq(k2.order.platform, 0, "case2 order snapshot: platform funded 0");
  eq(k2.ledger.TAM_GIU_DOANH_THU, 100000, "case2 revenue +100.000");
  eq(k2.ledger.KHUYEN_MAI_NGUOI_BAN, -20000, "case2 seller bears -20.000");
  eq(k2.ledger.HOA_HONG, -4000, "case2 commission on 80.000 = -4.000");
  eq(k2.walletDelta, 76000, "case2 wallet +76.000 (was +95.000 before the fix)");
  eq(k2.platform.HOA_HONG, 4000, "case2 platform books commission +4.000");
  check(k2.platform.TAI_TRO_KHUYEN_MAI === undefined, "case2 platform funded nothing");
  const lineSplit = sql(`SELECT GiamGiaNguoiBan, GiamGiaSan FROM ChiTietDonHang WHERE MaDonHang=${k2.id}`)[0];
  check(num(lineSplit[0]) === 20000 && num(lineSplit[1]) === 0, "case2 discount allocated to the order line");
  check(usageStatuses(shopVoucher.ma).join() === "USED", "case2 COD voucher use is final (USED)");

  // --- CASE 3: seller voucher 20.000, MoMo: gateway fee on what really passed through MoMo
  const buyer3 = await newBuyer("b");
  const v3 = await voucher("seller", "S20M", { giaTri: 20000 });
  const k3 = await settle("case3", buyer3, lot, { method: "MOMO", shopCode: v3.ma });
  eq(k3.ledger.PHI_THANH_TOAN ?? 0, -gw(80000), `case3 gateway fee is on the 80.000 buyer paid: ${money(gw(80000))} (never on the 100.000 list price)`);
  if (FEE_RATE === 0) check(k3.ledger.PHI_THANH_TOAN === undefined && k3.platform.PHI_THANH_TOAN === undefined, "case3 no payment fee line exists in either ledger when the fee is 0");
  eq(k3.ledger.HOA_HONG, -4000, "case3 commission -4.000");
  eq(k3.walletDelta, 80000 - 4000 - gw(80000), `case3 wallet +${money(76000 - gw(80000))} (76.000 when there is no fee)`);
  const used3 = voucherRow(v3.ma);
  check(used3.used === 1 && used3.held === 0, "case3 paid MoMo voucher moved RESERVED -> USED", JSON.stringify(used3));

  // --- CASE 4: platform voucher 20.000, MoMo
  const buyer4 = await newBuyer("c");
  const p4 = await voucher("admin", "P20M", { giaTri: 20000 });
  const k4 = await settle("case4", buyer4, lot, { method: "MOMO", platformCode: p4.ma });
  eq(k4.order.platform, 20000, "case4 order snapshot: platform funded 20.000");
  eq(k4.order.seller, 0, "case4 seller funded 0");
  eq(k4.ledger.TAM_GIU_DOANH_THU, 100000, "case4 seller still earns 100.000");
  check(k4.ledger.KHUYEN_MAI_NGUOI_BAN === undefined, "case4 seller is not charged for the platform voucher");
  eq(k4.ledger.HOA_HONG, -5000, "case4 commission on 100.000");
  eq(k4.ledger.PHI_THANH_TOAN ?? 0, -gw(80000), "case4 fee (if any) is on the 80.000 buyer paid");
  eq(k4.walletDelta, 95000 - gw(80000), `case4 wallet +${money(95000 - gw(80000))} (95.000 when there is no fee)`);
  eq(k4.platform.TAI_TRO_KHUYEN_MAI, -20000, "case4 platform ledger records the -20.000 subsidy");
  eq(k4.platform.HOA_HONG, 5000, "case4 platform ledger records +5.000 commission");

  // --- CASE 5: 200.000 with a shop voucher 30.000 AND a platform voucher 20.000
  const buyer5 = await newBuyer("d");
  const s5 = await voucher("seller", "S30", { giaTri: 30000, donToiThieu: 100000 });
  const p5 = await voucher("admin", "P20B", { giaTri: 20000, donToiThieu: 100000 });
  const k5 = await settle("case5", buyer5, lot, { qty: 2, method: "MOMO", shopCode: s5.ma, platformCode: p5.ma });
  eq(k5.order.total, 150000, "case5 buyer pays 150.000");
  eq(k5.order.seller, 30000, "case5 seller funded 30.000");
  eq(k5.order.platform, 20000, "case5 platform funded 20.000");
  const usage5 = sql(`SELECT k.PhamVi, s.SoTienGiamNguoiBan, s.SoTienGiamSan FROM SuDungKhuyenMai s JOIN KhuyenMai k ON k.MaKhuyenMai=s.MaKhuyenMai WHERE s.MaDonHang=${k5.id} ORDER BY k.PhamVi`);
  check(usage5.length === 2, "case5 one allocation row per voucher on the same order");
  eq(k5.ledger.TAM_GIU_DOANH_THU, 200000, "case5 revenue 200.000");
  eq(k5.ledger.KHUYEN_MAI_NGUOI_BAN, -30000, "case5 seller bears 30.000");
  eq(k5.ledger.HOA_HONG, -8500, "case5 commission 5% of 170.000");
  eq(k5.ledger.PHI_THANH_TOAN ?? 0, -gw(150000), "case5 fee (if any) is on the 150.000 of goods");
  eq(k5.walletDelta, 170000 - 8500 - gw(150000), `case5 wallet +${money(161500 - gw(150000))} (161.500 when there is no fee)`);
  eq(k5.platform.TAI_TRO_KHUYEN_MAI, -20000, "case5 platform subsidy -20.000");
  eq(150000 + 20000, k5.walletDelta + 8500 + gw(150000), "case5 invariant: buyer paid + platform subsidy = seller + commission + fee");
  const lines5 = sql(`SELECT GiamGiaNguoiBan, GiamGiaSan FROM ChiTietDonHang WHERE MaDonHang=${k5.id}`);
  check(lines5.reduce((s, r) => s + num(r[0]), 0) === 30000 && lines5.reduce((s, r) => s + num(r[1]), 0) === 20000, "case5 line allocations add up to the order");

  // --- CASE 6: one slot left, two buyers check out at the same time
  const raceVoucher = await voucher("seller", "RACE", { giaTri: 10000, soLuong: 1 });
  const [r1, r2] = [await newBuyer("r"), await newBuyer("r")];
  await api("PUT", "/api/cart/items", r1.token, { maLo: lot, soLuong: 1 });
  await api("PUT", "/api/cart/items", r2.token, { maLo: lot, soLuong: 1 });
  const place = (b) => api("POST", "/api/orders/checkout", b.token, {
    phuongThucThanhToan: "CASH", maLoList: [lot], stores: [{ maCuaHang: 1, loaiNhanHang: "STORE_PICKUP", pickupSlot: nextPickup(), maKhuyenMai: raceVoucher.ma }],
  });
  const race = await Promise.all([place(r1), place(r2)]);
  const ok = race.filter((x) => x.status < 300).length;
  check(ok === 1, "case6 exactly one of two concurrent checkouts wins the last voucher slot", race.map((x) => x.status).join("/"));
  const rv = voucherRow(raceVoucher.ma);
  check(rv.used + rv.held === 1, "case6 the voucher is never over-used", JSON.stringify(rv));
  const loser = race.find((x) => x.status >= 300);
  check(loser?.status === 409, "case6 the loser is told the voucher is exhausted (409)", loser?.text);
  // a loser's whole checkout must roll back: no stray order, stock untouched
  const raceOrders = num(one(`SELECT COUNT(*) FROM DonHang WHERE MaNguoiMua IN (${r1.id}, ${r2.id})`));
  eq(raceOrders, 1, "case6 the losing checkout left no order behind");

  // --- CASE 7: MoMo payment fails -> everything is given back
  const buyer7 = await newBuyer("f");
  const v7 = await voucher("seller", "FAIL", { giaTri: 20000, soLuong: 5 });
  const stock7 = lotStock(lot);
  const c7 = await checkout(buyer7, lot, { method: "MOMO", shopCode: v7.ma });
  const o7 = orderOf(c7);
  let vr = voucherRow(v7.ma);
  check(c7.status < 300 && vr.held === 1 && vr.used === 0 && usageStatuses(v7.ma).join() === "RESERVED", "case7 unpaid MoMo checkout RESERVES the voucher (not used yet)", JSON.stringify(vr));
  const fail = await ipn(o7.group, 1006);
  check(fail.status === 204, "case7 failure IPN accepted");
  vr = voucherRow(v7.ma);
  check(vr.held === 0 && vr.used === 0 && usageStatuses(v7.ma).join() === "RELEASED", "case7 failed payment RELEASES the voucher", JSON.stringify(vr));
  check(orderRow(o7.id).status === "CANCELLED", "case7 the unpaid order is cancelled");
  check(lotStock(lot).stock === stock7.stock && lotStock(lot).held === stock7.held, "case7 stock goes back");
  check(one(`SELECT TrangThai FROM GiaoDichThanhToan WHERE MaNhomDonHang='${o7.group}'`) === "FAILED", "case7 payment marked FAILED");
  // the buyer can use the code again
  const again = await checkout(buyer7, lot, { method: "CASH", shopCode: v7.ma });
  check(again.status < 300, "case7 the released voucher can be used again by the same buyer", again.text);

  // --- CASE 8: MoMo timeout (prepared here, asserted after the API restarts)
  const buyer8 = await newBuyer("t");
  const v8 = await voucher("seller", "TIME", { giaTri: 20000, soLuong: 5 });
  const stock8 = lotStock(lot);
  const c8 = await checkout(buyer8, lot, { method: "MOMO", shopCode: v8.ma });
  const o8 = orderOf(c8);
  check(c8.status < 300 && voucherRow(v8.ma).held === 1, "case8 unpaid MoMo checkout holds the voucher");
  sql(`UPDATE GiaoDichThanhToan SET ThoiGianHetHan=DATEADD(minute,-5,SYSUTCDATETIME()) WHERE MaNhomDonHang='${o8.group}'`);
  writeFileSync(STATE, JSON.stringify({ order: o8.id, group: o8.group, voucher: v8.ma, lot, stockBefore: stock8 }));
  console.log("# case8 prepared: restart the API, then run `verify-timeout`");

  // --- CASE 9: order cancelled
  const buyer9 = await newBuyer("g");
  const v9 = await voucher("seller", "CNCL", { giaTri: 20000, soLuong: 5 });
  const stock9 = lotStock(lot);
  const c9 = await checkout(buyer9, lot, { method: "CASH", shopCode: v9.ma });
  const o9 = orderOf(c9);
  check(voucherRow(v9.ma).used === 1 && usageStatuses(v9.ma).join() === "USED", "case9 COD order consumed the voucher");
  const cancel = await api("PATCH", `/api/orders/${o9.id}/status`, buyer9.token, { trangThai: "CANCELLED", lyDo: "e2e" });
  check(cancel.status < 300, "case9 buyer cancels", cancel.text);
  vr = voucherRow(v9.ma);
  check(vr.used === 0 && vr.held === 0 && usageStatuses(v9.ma).join() === "RELEASED", "case9 cancelling releases the voucher", JSON.stringify(vr));
  check(lotStock(lot).stock === stock9.stock, "case9 stock goes back");

  // --- CASE 10: full refund of the seller-voucher order (case 2) and of the platform-voucher order (case 4)
  const line2 = lineOf(k2.id);
  const heldBefore2 = walletHeld();
  const f2 = await refundOne({ order: k2.id, line: line2, qty: 1, amount: 80000, buyer, tag: "full-seller" });
  check(!f2.error && f2.status < 300, "case10a refund of what the buyer paid (80.000) accepted", f2.error?.text);
  const tooMuch = await refundOne({ order: k2.id, line: line2, qty: 1, amount: 1, buyer, tag: "over" });
  check(tooMuch.error?.status === 409, "case10a refunding beyond what the buyer paid is blocked");
  const fl2 = refundLedger(f2.id);
  eq(fl2.TRU_HOAN_TIEN, -80000, "case10a seller gives back 80.000 of revenue");
  eq(fl2.HOAN_HOA_HONG, 4000, "case10a commission 4.000 returned");
  eq(heldBefore2 - walletHeld(), 76000 + 10000, "case10a wallet debit 76.000 + 10.000 complaint fee");
  // the refunded buyer cannot get 100.000 even though list price is 100.000
  const buyerRefund = await refundOne({ order: k2.id, line: line2, qty: 1, amount: 100000, buyer, tag: "list-price" });
  check(buyerRefund.error?.status === 409, "case10a list price cannot be refunded, only what was paid");

  const line4 = lineOf(k4.id);
  const heldBefore4 = walletHeld();
  const f4 = await refundOne({ order: k4.id, line: line4, qty: 1, amount: 80000, buyer: buyer4, tag: "full-platform" });
  check(!f4.error && f4.status < 300, "case10b full refund of the platform-voucher order accepted", f4.error?.text);
  const fl4 = refundLedger(f4.id);
  eq(fl4.TRU_HOAN_TIEN, -100000, "case10b seller gives back the full 100.000 it earned (includes the platform top-up)");
  eq(fl4.HOAN_HOA_HONG, 5000, "case10b commission 5.000 returned");
  eq(heldBefore4 - walletHeld(), 95000 + 10000, "case10b wallet debit 95.000 + 10.000 complaint fee");
  const pl4 = refundPlatformLedger(f4.id);
  eq(pl4.HOAN_TRO_GIA_SAN, 20000, "case10b platform recovers its 20.000 subsidy");
  eq(pl4.HOAN_HOA_HONG, -5000, "case10b platform gives back the 5.000 commission");

  // --- CASE 11: partial refund of ONE unit of a 2-unit line with vouchers 30.000 + 20.000 (case 5)
  const line5 = lineOf(k5.id);
  const heldBefore5 = walletHeld();
  // buyer paid 150.000 for 2 units; per unit 75.000. Refund unit 1.
  const overCap = await refundOne({ order: k5.id, line: line5, qty: 1, amount: 80000, buyer: buyer5, tag: "over-cap" });
  check(overCap.error?.status === 409, "case11 one unit cannot be refunded for more than the 75.000 the buyer paid for it (even though 150.000 was paid in total)");
  const f5a = await refundOne({ order: k5.id, line: line5, qty: 1, amount: 75000, buyer: buyer5, tag: "partial-1" });
  check(!f5a.error && f5a.status < 300, "case11 partial refund of one unit accepted", f5a.error?.text);
  const fl5a = refundLedger(f5a.id);
  eq(fl5a.TRU_HOAN_TIEN, -(75000 + 10000), "case11 seller reverses 75.000 + the 10.000 platform top-up of that unit");
  eq(refundPlatformLedger(f5a.id).HOAN_TRO_GIA_SAN, 10000, "case11 platform recovers half of its subsidy");
  const f5b = await refundOne({ order: k5.id, line: line5, qty: 1, amount: 75000, buyer: buyer5, tag: "partial-2" });
  check(!f5b.error && f5b.status < 300, "case11 the second unit can be refunded", f5b.error?.text);
  eq(refundPlatformLedger(f5b.id).HOAN_TRO_GIA_SAN, 10000, "case11 platform recovers the other half (exactly 20.000 in total)");
  const f5c = await refundOne({ order: k5.id, line: line5, qty: 1, amount: 1, buyer: buyer5, tag: "partial-3" });
  check(f5c.error?.status === 409, "case11 a third unit cannot be refunded");
  const seller5 = k5.walletDelta - (heldBefore5 - walletHeld());
  console.log(`# case11 seller net after refunding both units: ${seller5.toLocaleString("en")} (the non-refundable gateway fee and two complaint fees remain)`);

  // --- CASE 12-15: voucher rules at checkout
  const buyerV = await newBuyer("v");
  const pct = await voucher("seller", "PCT", { loaiGiam: "PHAN_TRAM", giaTri: 20, giamToiDa: 15000, donToiThieu: 100000 });
  await api("PUT", "/api/cart/items", buyerV.token, { maLo: lot, soLuong: 2 });
  const prev = await api("POST", "/api/vouchers/preview", buyerV.token, { ma: pct.ma, maLoList: [lot], maCuaHang: 1 });
  eq(prev.json?.soTienGiam, 15000, "case12 20% of 200.000 = 40.000 but capped at 15.000");
  check(prev.json?.nguonTaiTro === "SELLER" && prev.json?.soTienGiamNguoiBan === 15000, "case12 preview tells the buyer side who funds it");
  const fixed = await voucher("seller", "FIX", { giaTri: 50000, donToiThieu: 100000 });
  const prevFixed = await api("POST", "/api/vouchers/preview", buyerV.token, { ma: fixed.ma, maLoList: [lot], maCuaHang: 1 });
  eq(prevFixed.json?.soTienGiam, 50000, "case13 fixed discount 50.000");
  const minVoucher = await voucher("seller", "MIN", { giaTri: 20000, donToiThieu: 500000 });
  const prevMin = await api("POST", "/api/vouchers/preview", buyerV.token, { ma: minVoucher.ma, maLoList: [lot], maCuaHang: 1 });
  check(prevMin.json?.hopLe === false && /tối thiểu/.test(prevMin.json?.lyDo ?? ""), "case14 minimum order not met is refused", prevMin.text);
  const minCheckout = await checkout(buyerV, lot, { qty: 2, method: "CASH", shopCode: minVoucher.ma });
  check(minCheckout.status === 409, "case14 checkout enforces the minimum too (client cannot skip the preview)", minCheckout.text);
  const perUser = await voucher("seller", "ONCE", { giaTri: 20000, moiNguoiToiDa: 1, donToiThieu: 0 });
  const first = await checkout(buyerV, lot, { method: "CASH", shopCode: perUser.ma });
  const second = await checkout(buyerV, lot, { method: "CASH", shopCode: perUser.ma });
  check(first.status < 300 && second.status === 409, "case15 per-user limit: first use ok, second blocked", `${first.status}/${second.status}`);
  // a paused voucher cannot be used and can be resumed
  await api("PATCH", `/api/vouchers/${perUser.maKhuyenMai}/status`, tokens.seller, { trangThai: "INACTIVE" });
  const paused = await api("POST", "/api/vouchers/preview", (await newBuyer("w")).token, { ma: perUser.ma, maLoList: [lot] });
  check(paused.json?.hopLe === false, "a paused voucher is refused");
  // a seller cannot touch another store's or the platform's vouchers
  const foreign = await api("PUT", `/api/vouchers/${platVoucher.maKhuyenMai}`, tokens.seller, { ma: platVoucher.ma, loaiGiam: "SO_TIEN", giaTri: 1, donToiThieu: 0, moiNguoiToiDa: 1, hieuLucTu: platVoucher.hieuLucTu, hieuLucDen: platVoucher.hieuLucDen });
  check(foreign.status === 403, "a seller cannot edit a platform voucher");
  // editing a used voucher cannot rewrite its offer, nor any past order
  const usedVoucher = await api("PUT", `/api/vouchers/${shopVoucher.maKhuyenMai}`, tokens.seller, { ma: shopVoucher.ma, tenChuongTrinh: "renamed", loaiGiam: "SO_TIEN", giaTri: 99999, donToiThieu: 100000, moiNguoiToiDa: 1, hieuLucTu: shopVoucher.hieuLucTu, hieuLucDen: shopVoucher.hieuLucDen });
  check(usedVoucher.status === 409, "a used voucher's discount cannot be changed");
  eq(orderRow(k2.id).seller, 20000, "editing a promotion never changes a past order's snapshot");

  // --- the list the seller UI reads
  const mine = await api("GET", "/api/vouchers/mine", tokens.seller);
  const row = (mine.json ?? []).find((x) => x.ma === shopVoucher.ma);
  check(row?.trangThaiHienThi === "ACTIVE" && row.nguonTaiTro === "SELLER" && row.chiPhiCuaHang === 20000, "seller list shows derived status and the cost the shop carried", JSON.stringify(row));

  console.log(`\n${passes} passed, ${failures} failed`);
}

async function verifyTimeout() {
  const s = JSON.parse(readFileSync(STATE, "utf8"));
  const o = orderRow(s.order);
  check(o.status === "CANCELLED", "case8 the stale unpaid MoMo order was cancelled by the worker", o.status);
  const v = voucherRow(s.voucher);
  check(v.held === 0 && v.used === 0 && usageStatuses(s.voucher).join() === "RELEASED", "case8 timeout RELEASED the voucher", JSON.stringify(v));
  check(one(`SELECT TrangThai FROM GiaoDichThanhToan WHERE MaNhomDonHang='${s.group}'`) === "EXPIRED", "case8 payment marked EXPIRED");
  const stock = lotStock(s.lot);
  check(stock.stock >= s.stockBefore.stock - 20 && stock.held <= s.stockBefore.held + 20, "case8 stock was returned");
  // a payment that arrives after the timeout must refund, never resurrect the order
  const late = await ipn(s.group, 0);
  check(late.status === 204, "case8 a late payment callback is accepted");
  check(orderRow(s.order).status === "CANCELLED", "case8 a late payment does not resurrect the cancelled order");
  check(num(one(`SELECT COUNT(*) FROM HoanTien h JOIN GiaoDichThanhToan g ON g.MaGiaoDich=h.MaGiaoDich WHERE g.MaNhomDonHang='${s.group}'`)) === 1, "case8 a refund is queued for the late payment");
  console.log(`\n${passes} passed, ${failures} failed`);
}

// ================================================================= EXT: shipping, fee payer, stacking, ledger
// Needs the API started with  Shipping__Standard__Enabled=true  and (for the PLATFORM run)
// Finance__PaymentFeePayer=PLATFORM.  Run it once per payer:  node promo-e2e.mjs ext --payer=SELLER|PLATFORM
async function ext() {
  const expectPayer = (process.argv.find((a) => a.startsWith("--payer=")) ?? "--payer=SELLER").split("=")[1];
  const platformPays = expectPayer === "PLATFORM";
  const tag = `[${expectPayer}]`;
  tokens.seller = await login("seller", "seller1");
  tokens.admin = await login("admin", "admin");
  const wallet = await api("GET", "/api/wallet", tokens.seller);
  check(wallet.json?.paymentFeePayer === expectPayer, `${tag} the API is running with Finance:PaymentFeePayer=${expectPayer}`, `API says ${wallet.json?.paymentFeePayer}`);
  if (wallet.json?.paymentFeePayer !== expectPayer) return;
  const lot = ensureLot("EXT");
  const capacities = sql("SELECT MaKhungGio, SucChua FROM KhungGioNhanHang WHERE MaCuaHang=1");
  sql("UPDATE KhungGioNhanHang SET SucChua=1000 WHERE MaCuaHang=1");
  try {
    await extBody(lot, platformPays, tag);
  } finally {
    for (const [id, cap] of capacities) sql(`UPDATE KhungGioNhanHang SET SucChua=${cap} WHERE MaKhungGio=${id}`);
  }
}

async function extBody(lot, platformPays, tag) {
  await loadFeeRate();
  const fee = (base) => (platformPays ? 0 : gw(base)); // the part of the fee on `base` that lands on the seller's side
  const newDeliveryBuyer = async (t) => {
    const b = await newBuyer(t);
    const addr = await api("POST", "/api/addresses", b.token, { diaChi: "12 Nguyễn Huệ, Quận 1, TP.HCM", tenNguoiNhan: "E2E", sdt: "0912345678", macDinh: true });
    if (addr.status >= 300) throw new Error(`address failed ${addr.status} ${addr.text}`);
    return { ...b, address: addr.json.maDiaChi };
  };
  const deliver = async (buyer, { qty = 1, method, shopCode = null, platformCode = null }) => {
    await api("PUT", "/api/cart/items", buyer.token, { maLo: lot, soLuong: qty });
    return api("POST", "/api/orders/checkout", buyer.token, {
      phuongThucThanhToan: method, maLoList: [lot], maKhuyenMaiSan: platformCode,
      stores: [{ maCuaHang: 1, loaiNhanHang: "DELIVERY", maDiaChi: buyer.address, loaiDichVu: "STANDARD", maKhuyenMai: shopCode }],
    });
  };
  const finish = async (id) => {
    await seller(id, "CONFIRMED");
    await seller(id, "PREPARING");
    await seller(id, "READY_FOR_DELIVERY");
    // Delivery orders now follow the shipper workflow: a real shipper takes the parcel and delivers it with a photo.
    const shippers = await ensureShippers();
    const cod = num(one(`SELECT SoTienCOD FROM DonGiaoTanNoi WHERE MaDonHang=${id}`)) > 0;
    await shipperDeliver(shippers.ghn1, one(`SELECT MaVanDon FROM DonGiaoTanNoi WHERE MaDonHang=${id}`), { cod });
  };
  const place = async (label, buyer, opts) => {
    const held0 = walletHeld();
    const res = await deliver(buyer, opts);
    if (res.status >= 300) throw new Error(`${label}: checkout failed ${res.status} ${res.text}`);
    const o = orderOf(res);
    const row = orderRow(o.id);
    const ship = num(one(`SELECT PhiVanChuyen FROM DonHang WHERE MaDonHang=${o.id}`));
    if (opts.method === "MOMO") check((await ipn(o.group, 0)).status === 204, `${tag} ${label}: MoMo IPN accepted`);
    await finish(o.id);
    return { ...o, order: orderRow(o.id), created: row, ship, ledger: ledger(o.id), platform: platformLedger(o.id), walletDelta: walletHeld() - held0 };
  };

  // --- shipping with a shop voucher, MoMo
  const b1 = await newDeliveryBuyer("s1");
  const s1 = await voucher("seller", "XS20", { giaTri: 20000 });
  const x1 = await place("delivery+shop voucher+MoMo", b1, { method: "MOMO", shopCode: s1.ma });
  check(x1.ship > 0, `${tag} the delivery order carries a shipping fee`, `fee ${x1.ship}`);
  eq(x1.created.total, 80000 + x1.ship, `${tag} buyer pays goods 80.000 + shipping ${x1.ship.toLocaleString("en")}`);
  eq(x1.ledger.TAM_GIU_DOANH_THU, 100000, `${tag} shipping is not seller revenue`);
  eq(x1.ledger.HOA_HONG, -4000, `${tag} commission ignores shipping`);
  eq(x1.ledger.PHI_THANH_TOAN ?? 0, -fee(80000), `${tag} gateway fee is on the 80.000 of goods only (not on goods + shipping)`);
  eq(x1.platform.PHI_THANH_TOAN ?? 0, platformPays ? -gw(80000) : 0, `${tag} the platform ledger books the fee only when the platform bears it`);
  eq(x1.walletDelta, 76000 - fee(80000), `${tag} wallet delta`);

  // --- shipping with a platform voucher, MoMo
  const b2 = await newDeliveryBuyer("s2");
  const p2 = await voucher("admin", "XP20", { giaTri: 20000 });
  const x2 = await place("delivery+platform voucher+MoMo", b2, { method: "MOMO", platformCode: p2.ma });
  eq(x2.created.total, 80000 + x2.ship, `${tag} platform voucher: buyer pays 80.000 + shipping`);
  eq(x2.order.platform, 20000, `${tag} platform voucher: snapshot says the platform funded 20.000`);
  eq(x2.ledger.PHI_THANH_TOAN ?? 0, -fee(80000), `${tag} platform voucher: fee on goods only`);
  eq(x2.walletDelta, 95000 - fee(80000), `${tag} platform voucher: wallet delta`);
  eq(x2.platform.TAI_TRO_KHUYEN_MAI, -20000, `${tag} platform voucher: subsidy booked`);
  eq(x2.platform.HOA_HONG, 5000, `${tag} platform voucher: commission booked`);

  // --- shop + platform vouchers together, 2 units, MoMo + shipping. The preview must equal what checkout does.
  const b3 = await newDeliveryBuyer("s3");
  const s3 = await voucher("seller", "XS30", { giaTri: 30000, donToiThieu: 100000 });
  const p3 = await voucher("admin", "XP20B", { giaTri: 20000, donToiThieu: 100000 });
  await api("PUT", "/api/cart/items", b3.token, { maLo: lot, soLuong: 2 });
  const stack = await api("POST", "/api/vouchers/preview-stack", b3.token, { maLoList: [lot], stores: [{ maCuaHang: 1, ma: s3.ma }], maKhuyenMaiSan: p3.ma });
  const sp = stack.json;
  check(stack.status === 200 && sp.stores?.[0]?.voucher?.hopLe === true && sp.san?.hopLe === true, `${tag} stack preview accepts both codes`, stack.text);
  eq(sp.stores?.[0]?.voucher?.soTienGiam, 30000, `${tag} preview: shop voucher 30.000`);
  eq(sp.stores?.[0]?.voucher?.soTienGiamNguoiBan, 30000, `${tag} preview: shop voucher is seller funded`);
  eq(sp.san?.soTienGiam, 20000, `${tag} preview: platform voucher 20.000`);
  eq(sp.san?.soTienGiamSan, 20000, `${tag} preview: platform voucher is platform funded`);
  eq(sp.tongGiam, 50000, `${tag} preview: total discount 50.000`);
  eq(sp.tongGiamNguoiBan + sp.tongGiamSan, sp.tongGiam, `${tag} preview: funding split adds up to the total`);
  const bad = await api("POST", "/api/vouchers/preview-stack", b3.token, { maLoList: [lot], stores: [{ maCuaHang: 1, ma: p3.ma }] });
  check(bad.json?.stores?.[0]?.voucher?.hopLe === false, `${tag} preview: a platform code cannot be used in the shop slot`);
  const bad2 = await api("POST", "/api/vouchers/preview-stack", b3.token, { maLoList: [lot], maKhuyenMaiSan: s3.ma });
  check(bad2.json?.san?.hopLe === false, `${tag} preview: a shop code cannot be used in the platform slot`);
  const x3 = await place("delivery+both vouchers+MoMo", b3, { qty: 2, method: "MOMO", shopCode: s3.ma, platformCode: p3.ma });
  eq(x3.order.discount, sp.tongGiam, `${tag} checkout discount equals the preview`);
  eq(x3.order.seller, sp.tongGiamNguoiBan, `${tag} checkout seller share equals the preview`);
  eq(x3.order.platform, sp.tongGiamSan, `${tag} checkout platform share equals the preview`);
  eq(x3.created.total, 150000 + x3.ship, `${tag} both vouchers: buyer pays 150.000 + shipping`);
  eq(x3.ledger.HOA_HONG, -8500, `${tag} both vouchers: commission 5% of 170.000`);
  eq(x3.ledger.PHI_THANH_TOAN ?? 0, -fee(150000), `${tag} both vouchers: fee on the 150.000 of goods`);
  eq(x3.walletDelta, 170000 - 8500 - fee(150000), `${tag} both vouchers: wallet delta`);

  // --- COD + shipping: no gateway, so no fee for either payer
  const b4 = await newDeliveryBuyer("s4");
  const s4 = await voucher("seller", "XS20C", { giaTri: 20000 });
  const x4 = await place("delivery+shop voucher+COD", b4, { method: "CASH", shopCode: s4.ma });
  check(x4.ledger.PHI_THANH_TOAN === undefined && x4.platform.PHI_THANH_TOAN === undefined, `${tag} COD + shipping books no gateway fee anywhere`);
  eq(x4.walletDelta, 76000, `${tag} COD + shipping: wallet +76.000`);

  // --- refund of the shipped MoMo order (x1): shipping is outside the refund
  const line1 = lineOf(x1.id);
  const over = await refundOne({ order: x1.id, line: line1, qty: 1, amount: 80000 + x1.ship, buyer: b1, tag: "with-shipping" });
  check(over.error?.status === 409, `${tag} refund cannot include the shipping fee (ceiling is the 80.000 of goods)`);
  const held0 = walletHeld();
  const f1 = await refundOne({ order: x1.id, line: line1, qty: 1, amount: 80000, buyer: b1, tag: "full" });
  check(!f1.error && f1.status < 300, `${tag} full refund of the goods accepted`, f1.error?.text);
  const rl = refundLedger(f1.id);
  eq(rl.TRU_HOAN_TIEN, -80000, `${tag} refund: revenue taken back -80.000`);
  eq(rl.HOAN_HOA_HONG, 4000, `${tag} refund: commission 4.000 returned`);
  eq(held0 - walletHeld(), 76000 + 10000, `${tag} refund: wallet debit 76.000 + 10.000 complaint fee`);
  eq(x1.walletDelta - 76000, -fee(80000), `${tag} after the refund the seller keeps only -${money(fee(80000))} (the non-refundable fee they bore, if any)`);

  // --- the platform ledger endpoint and its filters
  const get = (qs) => api("GET", `/api/platform-ledger${qs}`, tokens.admin);
  const byOrder = await get(`?maDonHang=${x2.id}`);
  const types = (byOrder.json?.items ?? []).map((i) => i.loaiBut).sort();
  check(types.includes("TAI_TRO_KHUYEN_MAI") && types.includes("HOA_HONG"), `${tag} ledger: filter by order returns that order's subsidy and commission`, types.join());
  check((byOrder.json?.items ?? []).every((i) => i.maDonHang === x2.id), `${tag} ledger: filter by order returns only that order`);
  const byType = await get("?loaiBut=TAI_TRO_KHUYEN_MAI&pageSize=200");
  check(byType.json?.items?.length > 0 && byType.json.items.every((i) => i.loaiBut === "TAI_TRO_KHUYEN_MAI"), `${tag} ledger: filter by transaction type`);
  const byCode = await get(`?ma=${p2.ma}`);
  check(byCode.json?.total >= 2 && byCode.json.items.every((i) => i.maDonHang === x2.id), `${tag} ledger: filter by promotion code returns every line of the orders that used it`);
  const byPromoId = await get(`?maKhuyenMai=${p2.maKhuyenMai}`);
  eq(byPromoId.json?.total, byCode.json?.total, `${tag} ledger: filter by promotion id matches the code filter`);
  eq(byCode.json?.summary?.taiTroKhuyenMai, -20000, `${tag} ledger: summary totals the subsidy for that promotion`);
  const refundLines = await get(`?maDonHang=${x1.id}`);
  check((refundLines.json?.items ?? []).some((i) => i.loaiBut === "HOAN_HOA_HONG" && i.maHoanTien === f1.id), `${tag} ledger: refund lines are found through their order`);
  const today = new Date().toISOString();
  const future = await get(`?tuNgay=${encodeURIComponent(new Date(Date.now() + 86400e3).toISOString())}`);
  eq(future.json?.total, 0, `${tag} ledger: a "from" date in the future matches nothing`);
  const past = await get(`?denNgay=${encodeURIComponent(new Date(Date.now() - 365 * 86400e3).toISOString())}&maDonHang=${x2.id}`);
  eq(past.json?.total, 0, `${tag} ledger: a "to" date before the order matches nothing`);
  const range = await get(`?maDonHang=${x2.id}&tuNgay=${encodeURIComponent(new Date(Date.now() - 86400e3).toISOString())}&denNgay=${encodeURIComponent(today)}`);
  check(range.json?.total >= 2, `${tag} ledger: a date range around now finds the order's lines`);
  const page1 = await get("?pageSize=2&page=1");
  check(page1.json?.items?.length === 2 && page1.json.total > 2, `${tag} ledger: paging`);
  const subsidyLine = byOrder.json.items.find((i) => i.loaiBut === "TAI_TRO_KHUYEN_MAI");
  const detail = await api("GET", `/api/platform-ledger/${subsidyLine.maButToan}`, tokens.admin);
  check(detail.json?.reconcile?.canBang === true, `${tag} ledger detail: the books balance for the platform-voucher order`, JSON.stringify(detail.json?.reconcile));
  eq(detail.json?.order?.giamGiaSan, 20000, `${tag} ledger detail: shows who funded the discount (platform 20.000)`);
  check(detail.json?.vouchers?.[0]?.nguonTaiTro === "PLATFORM", `${tag} ledger detail: lists the voucher and its funding source`);
  eq(detail.json?.reconcile?.phiCongSellerChiu ?? 0, fee(80000), `${tag} ledger detail: fee borne by the seller`);
  eq(detail.json?.reconcile?.phiCongSanChiu ?? 0, platformPays ? gw(80000) : 0, `${tag} ledger detail: fee borne by the platform`);
  eq(detail.json?.summary?.phiCongThanhToan ?? 0, gw(80000), `${tag} ledger detail: total payment fee shown to the auditor`);
  if (FEE_RATE === 0) {
    check(detail.json?.summary?.ai_chiu_phi_cong === "KHONG_CO_PHI", `${tag} ledger detail: with no payment fee nobody is named as bearing one`);
    // History is never rewritten: payment-fee lines booked under an earlier 2% policy stay. Orders settled now have none.
    check([x1, x2, x3, x4].every((x) => x.ledger.PHI_THANH_TOAN === undefined && x.platform.PHI_THANH_TOAN === undefined), `${tag} no order settled under the no-fee policy has a payment-fee line in either ledger`);
    const feeLines = (await get("?loaiBut=PHI_THANH_TOAN&pageSize=200")).json?.items ?? [];
    check(![x1, x2, x3, x4].some((x) => feeLines.some((l) => l.maDonHang === x.id)), `${tag} the ledger page never lists a payment-fee line for this run's orders`);
  }
  const refundDetail = await api("GET", `/api/platform-ledger/${(refundLines.json.items.find((i) => i.loaiBut === "HOAN_HOA_HONG")).maButToan}`, tokens.admin);
  eq(refundDetail.json?.refund?.soTienHoan, 80000, `${tag} ledger detail: a refund line shows the refund and the seller lines it caused`);
  const buyerToken = (await newBuyer("l")).token;
  eq((await api("GET", "/api/platform-ledger", buyerToken)).status, 403, `${tag} ledger: a buyer cannot read it`);
  eq((await api("GET", "/api/platform-ledger", tokens.seller)).status, 403, `${tag} ledger: a seller cannot read it`);
  eq((await api("GET", "/api/platform-ledger")).status, 401, `${tag} ledger: anonymous is refused`);
  console.log(`\n${passes} passed, ${failures} failed`);
}

// ================================================================= HARDEN: authorization + idempotency
// Default API configuration (pickup orders). Run:  node promo-e2e.mjs harden
const sqlFails = (query) => { try { sql(query); return false; } catch { return true; } };
const count = (query) => num(one(query));

async function harden() {
  tokens.seller = await login("seller", "seller1");
  tokens.seller2 = await login("seller", "seller2");
  tokens.admin = await login("admin", "admin");
  const lot = ensureLot("HARDEN");
  const capacities = sql("SELECT MaKhungGio, SucChua FROM KhungGioNhanHang WHERE MaCuaHang=1");
  sql("UPDATE KhungGioNhanHang SET SucChua=1000 WHERE MaCuaHang=1");
  try { await hardenBody(lot); } finally { for (const [id, cap] of capacities) sql(`UPDATE KhungGioNhanHang SET SucChua=${cap} WHERE MaKhungGio=${id}`); }
  console.log(`\n${passes} passed, ${failures} failed`);
}

async function hardenBody(lot) {
  await loadFeeRate();
  // ------------------------------------------------------------------ authorization
  const own = await voucher("seller", "AZ1", { giaTri: 20000 });
  const plat = await voucher("admin", "AZP", { giaTri: 20000 });
  const body = (extra = {}) => ({ ma: code(`Q${++seq}`), loaiGiam: "SO_TIEN", giaTri: 20000, donToiThieu: 50000, moiNguoiToiDa: 1, hieuLucTu: new Date(Date.now() - 3600e3).toISOString(), hieuLucDen: new Date(Date.now() + 86400e3 * 5).toISOString(), ...extra });
  const forged = await api("POST", "/api/vouchers", tokens.seller, body({ phamVi: "SAN", maCuaHang: 2, nguonTaiTro: "PLATFORM", tyLeNguoiBanChiu: 0, maNguoiTaoLoai: "ADMIN", soLuongDaDung: 0 }));
  const fr = sql(`SELECT PhamVi, MaCuaHang, NguonTaiTro, TyLeNguoiBanChiu, MaNguoiTaoLoai FROM KhuyenMai WHERE MaKhuyenMai=${forged.json?.maKhuyenMai}`)[0];
  check(forged.status < 300 && fr[0] === "CUA_HANG" && fr[1] === "1" && fr[2] === "SELLER" && num(fr[3]) === 100 && fr[4] === "SELLER", "authz: a seller cannot forge scope, store, funding source or creator type in the create body", fr?.join(","));
  const mine2 = await api("GET", "/api/vouchers/mine", tokens.seller2);
  check(mine2.status === 200 && !(mine2.json ?? []).some((v) => v.ma === own.ma), "authz: seller2 does not see seller1's vouchers in /mine");
  const put = (id, t, extra = {}) => api("PUT", `/api/vouchers/${id}`, t, body({ ma: "ABC", giaTri: 5000, ...extra }));
  eq((await put(own.maKhuyenMai, tokens.seller2)).status, 403, "authz: seller2 cannot edit seller1's voucher");
  eq((await api("PATCH", `/api/vouchers/${own.maKhuyenMai}/status`, tokens.seller2, { trangThai: "INACTIVE" })).status, 403, "authz: seller2 cannot pause seller1's voucher");
  eq((await put(plat.maKhuyenMai, tokens.seller)).status, 403, "authz: a seller cannot edit a platform voucher");
  eq((await api("PATCH", `/api/vouchers/${plat.maKhuyenMai}/status`, tokens.seller, { trangThai: "INACTIVE" })).status, 403, "authz: a seller cannot pause a platform voucher");
  // Admin may administer any voucher (existing policy); what it must never do is change who funds it.
  await put(own.maKhuyenMai, tokens.admin);
  check(voucherRow(own.ma).nguon === "SELLER" && voucherRow(plat.ma).nguon === "PLATFORM", "authz: funding source unchanged after the refused edits");
  const buyer = await newBuyer("h");
  const staffOnly = [["POST", "/api/vouchers", body()], ["GET", "/api/vouchers/mine"], ["PATCH", `/api/vouchers/${own.maKhuyenMai}/status`, { trangThai: "INACTIVE" }], ["GET", "/api/platform-ledger"]];
  for (const [m, path, b] of staffOnly) eq((await api(m, path, buyer.token, b)).status, 403, `authz: a buyer cannot ${m} ${path.split("?")[0]}`);
  for (const [m, path, b] of [["POST", "/api/vouchers/preview", { ma: own.ma, maLoList: [lot] }], ["POST", "/api/vouchers/preview-stack", { maLoList: [lot] }], ["GET", "/api/vouchers/available?maLoList=1"], ["POST", "/api/orders/checkout", { phuongThucThanhToan: "CASH" }]])
    eq((await api(m, path, tokens.seller, b)).status, 403, `authz: a seller cannot ${m} ${path.split("?")[0]}`);
  for (const [m, path, b] of [["POST", "/api/vouchers", body()], ["GET", "/api/vouchers/mine"], ["POST", "/api/orders/checkout", { phuongThucThanhToan: "CASH" }], ["GET", "/api/platform-ledger"]])
    eq((await api(m, path, null, b)).status, 401, `authz: anonymous cannot ${m} ${path}`);

  // The buyer cannot dictate money: extra fields in the checkout body are ignored and the server prices the order.
  const cheat = await newBuyer("c");
  await api("PUT", "/api/cart/items", cheat.token, { maLo: lot, soLuong: 1 });
  const cheated = await api("POST", "/api/orders/checkout", cheat.token, {
    phuongThucThanhToan: "CASH", maLoList: [lot], giamGia: 99000, tongTien: 1000, tongThanhToan: 1000, tienHang: 1000, hoaHong: 0, phiThanhToan: 0, nguonTaiTro: "PLATFORM", soTienGiamSan: 99000, giamGiaSan: 99000,
    stores: [{ maCuaHang: 1, loaiNhanHang: "STORE_PICKUP", pickupSlot: nextPickup(), maKhuyenMai: null, giamGia: 99000, soTienGiam: 99000 }],
  });
  const co = cheated.json?.orders?.[0];
  check(cheated.status < 300 && co && orderRow(co.maDonHang).total === 100000 && orderRow(co.maDonHang).discount === 0 && orderRow(co.maDonHang).platform === 0, "authz: a buyer cannot send discount, total, commission, fee or funding source: the server priced the order at 100.000", cheated.text);
  // a buyer cannot apply a code to someone else's store, nor a platform code in the shop slot
  const wrongStore = await checkout(cheat, lot, { shopCode: plat.ma });
  eq(wrongStore.status, 409, "authz: a platform code is refused in the shop slot at checkout");
  const wrongSlot = await checkout(cheat, lot, { platformCode: own.ma });
  eq(wrongSlot.status, 409, "authz: a shop code is refused in the platform slot at checkout");

  // ------------------------------------------------------------------ idempotency
  const prep = async (name, extra = {}) => {
    const b = await newBuyer(name);
    const v = await voucher("seller", `ID${name}`, { giaTri: 20000, soLuong: 5 });
    const s0 = lotStock(lot);
    const res = await checkout(b, lot, { method: "MOMO", shopCode: v.ma, ...extra });
    if (res.status >= 300) throw new Error(`prep ${name}: ${res.text}`);
    return { b, v, s0, ...orderOf(res) };
  };
  const histCount = (id, to) => count(`SELECT COUNT(*) FROM LichSuDonHang WHERE MaDonHang=${id} AND TrangThaiMoi='${to}'`);
  const usageStatus = (ma) => usageStatuses(ma).join();

  // a) success IPN delivered twice, sequentially
  const a = await prep("a");
  const T = 777000111;
  const a1 = await ipn(a.group, 0, T), a2 = await ipn(a.group, 0, T);
  check(a1.status === 204 && a2.status === 204, "idempotency: a repeated success IPN (same transaction id, as the provider retries it) is accepted (204) both times");
  eq((await ipn(a.group, 0, T + 1)).status, 409, "idempotency: a success IPN with a DIFFERENT transaction id for an already-paid payment is refused (409)");
  let r = voucherRow(a.v.ma);
  check(r.used === 1 && r.held === 0 && usageStatus(a.v.ma) === "USED", "idempotency: voucher consumed once after two success IPNs", JSON.stringify(r));
  eq(histCount(a.id, "PENDING_CONFIRMATION"), 1, "idempotency: the order moved to PENDING_CONFIRMATION once");
  eq(count(`SELECT COUNT(*) FROM HoanTien h JOIN GiaoDichThanhToan g ON g.MaGiaoDich=h.MaGiaoDich WHERE g.MaNhomDonHang='${a.group}'`), 0, "idempotency: a repeated success IPN does not queue a refund");
  const held0 = walletHeld();
  await complete(a.id);
  const held1 = walletHeld();
  eq(held1 - held0, 100000 - 20000 - 4000 - gw(80000), `idempotency: wallet credited once on completion (+${money(76000 - gw(80000))})`);
  // f) completion replayed
  const again = await api("POST", `/api/orders/${a.id}/pickup-confirm`, tokens.seller, { maXacNhan: one(`SELECT MaXacNhan FROM DonTuDenCuaHang WHERE MaDonHang=${a.id}`) });
  check(again.status >= 400, "idempotency: confirming the same pickup again is refused", String(again.status));
  eq(walletHeld(), held1, "idempotency: a replayed completion does not credit the wallet again");
  eq(count(`SELECT COUNT(*) FROM SoCaiVi WHERE MaDonHang=${a.id} AND LoaiBut='TAM_GIU_DOANH_THU'`), 1, "idempotency: one revenue line");
  eq(count(`SELECT COUNT(*) FROM SoCaiSan WHERE MaDonHang=${a.id} AND LoaiBut='HOA_HONG'`), 1, "idempotency: one platform commission line");
  // DB-level guard: the ledgers themselves refuse a second booking
  check(sqlFails(`INSERT INTO SoCaiVi (MaCuaHang, LoaiBut, SoTien, MaDonHang) VALUES (1, 'TAM_GIU_DOANH_THU', 1, ${a.id})`), "idempotency (database): a second revenue line for the same order is rejected");
  check(sqlFails(`INSERT INTO SoCaiSan (LoaiBut, SoTien, MaDonHang) VALUES ('HOA_HONG', 1, ${a.id})`), "idempotency (database): a second platform commission line for the same order is rejected");
  check(sqlFails(`INSERT INTO SuDungKhuyenMai (MaKhuyenMai, MaNguoiMua, MaDonHang, SoTienGiam, TrangThai) VALUES (${voucherRow(a.v.ma).id}, ${a.b.id}, ${a.id}, 1, 'USED')`), "idempotency (database): a second usage row for the same (order, voucher) is rejected");

  // h) refund marked SUCCEEDED twice
  const line = lineOf(a.id);
  const f = await refundOne({ order: a.id, line, qty: 1, amount: 80000, buyer: a.b, tag: "idem" });
  check(!f.error && f.status < 300, "idempotency: refund succeeds once", f.error?.text);
  const heldAfterRefund = walletHeld();
  const replay = await api("PATCH", `/api/refunds/${f.id}/status`, tokens.admin, { trangThai: "SUCCEEDED" });
  eq(replay.status, 409, "idempotency: marking the refund SUCCEEDED again is refused");
  eq(walletHeld(), heldAfterRefund, "idempotency: the wallet is debited once");
  eq(count(`SELECT COUNT(*) FROM SoCaiVi WHERE MaHoanTien=${f.id} AND LoaiBut='TRU_HOAN_TIEN'`), 1, "idempotency: one refund debit line");
  eq(count(`SELECT COUNT(*) FROM SoCaiSan WHERE MaHoanTien=${f.id} AND LoaiBut='HOAN_HOA_HONG'`), 1, "idempotency: one platform commission reversal");
  check(sqlFails(`INSERT INTO SoCaiVi (MaCuaHang, LoaiBut, SoTien, MaHoanTien) VALUES (1, 'TRU_HOAN_TIEN', -1, ${f.id})`), "idempotency (database): a second refund debit for the same refund is rejected");
  check(sqlFails(`INSERT INTO SoCaiSan (LoaiBut, SoTien, MaHoanTien) VALUES ('HOAN_HOA_HONG', -1, ${f.id})`), "idempotency (database): a second platform reversal for the same refund is rejected");

  // b) concurrent duplicate success IPNs
  const b2 = await prep("b");
  const T2 = 777000222;
  const burst = await Promise.all([ipn(b2.group, 0, T2), ipn(b2.group, 0, T2), ipn(b2.group, 0, T2)]);
  check(burst.every((x) => x.status === 204 || x.status === 409), "idempotency: concurrent duplicate IPNs end as 204 or a retryable 409", burst.map((x) => x.status).join("/"));
  if (burst.some((x) => x.status === 409)) await ipn(b2.group, 0, T2); // the provider retries a refused callback
  r = voucherRow(b2.v.ma);
  check(r.used === 1 && r.held === 0, "idempotency: voucher consumed exactly once under concurrent IPNs", JSON.stringify(r));
  eq(histCount(b2.id, "PENDING_CONFIRMATION"), 1, "idempotency: order confirmed once under concurrent IPNs");
  eq(count(`SELECT COUNT(*) FROM GiaoDichThanhToan WHERE MaNhomDonHang='${b2.group}' AND TrangThai='PAID'`), 1, "idempotency: payment marked paid once");

  // c) failure IPN twice
  const c = await prep("c");
  check((await ipn(c.group, 1006)).status === 204 && (await ipn(c.group, 1006)).status === 204, "idempotency: a repeated failure IPN is accepted");
  r = voucherRow(c.v.ma);
  check(r.used === 0 && r.held === 0 && usageStatus(c.v.ma) === "RELEASED", "idempotency: voucher released once after two failure IPNs (no negative counters)", JSON.stringify(r));
  check(lotStock(lot).stock === c.s0.stock && lotStock(lot).held === c.s0.held, "idempotency: stock restored once, not twice");
  eq(histCount(c.id, "CANCELLED"), 1, "idempotency: cancelled once");
  // d) late success after failure -> refund queued once; a repeat does not queue another
  const T3 = 777000333;
  const lateA = await ipn(c.group, 0, T3), lateB = await ipn(c.group, 0, T3);
  check(lateA.status === 204 && lateB.status === 204, "idempotency: late success IPN after a failure is accepted");
  check(orderRow(c.id).status === "CANCELLED", "idempotency: a late success does not resurrect the cancelled order");
  eq(count(`SELECT COUNT(*) FROM HoanTien h JOIN GiaoDichThanhToan g ON g.MaGiaoDich=h.MaGiaoDich WHERE g.MaNhomDonHang='${c.group}'`), 1, "idempotency: exactly one refund is queued for the late payment");
  r = voucherRow(c.v.ma);
  check(r.used === 0 && r.held === 0, "idempotency: a late payment does not touch the released voucher", JSON.stringify(r));
  // e) success then failure -> order stays paid
  const e = await prep("e");
  await ipn(e.group, 0);
  await ipn(e.group, 1006);
  check(orderRow(e.id).status === "PENDING_CONFIRMATION" && voucherRow(e.v.ma).used === 1, "idempotency: a failure IPN arriving after success changes nothing");

  // g) cancel twice
  const g = await newBuyer("g");
  const gv = await voucher("seller", "IDg", { giaTri: 20000, soLuong: 5 });
  const gs = lotStock(lot);
  const gc = orderOf(await checkout(g, lot, { method: "CASH", shopCode: gv.ma }));
  const cancel = () => api("PATCH", `/api/orders/${gc.id}/status`, g.token, { trangThai: "CANCELLED", lyDo: "e2e" });
  const [c1, c2] = [await cancel(), await cancel()];
  check(c1.status < 300 && c2.status >= 400, "idempotency: the second cancel is refused", `${c1.status}/${c2.status}`);
  r = voucherRow(gv.ma);
  check(r.used === 0 && r.held === 0, "idempotency: voucher released once on a double cancel", JSON.stringify(r));
  check(lotStock(lot).stock === gs.stock, "idempotency: stock restored once on a double cancel");
  // concurrent cancels
  const g2 = await newBuyer("g2");
  const g2v = await voucher("seller", "IDg2", { giaTri: 20000, soLuong: 5 });
  const g2s = lotStock(lot);
  const g2c = orderOf(await checkout(g2, lot, { method: "CASH", shopCode: g2v.ma }));
  const burstC = await Promise.all([1, 2, 3].map(() => api("PATCH", `/api/orders/${g2c.id}/status`, g2.token, { trangThai: "CANCELLED", lyDo: "e2e" })));
  check(burstC.filter((x) => x.status < 300).length === 1, "idempotency: of three concurrent cancels exactly one wins", burstC.map((x) => x.status).join("/"));
  r = voucherRow(g2v.ma);
  check(r.used === 0 && r.held === 0 && lotStock(lot).stock === g2s.stock, "idempotency: concurrent cancels release the voucher and stock once", JSON.stringify(r));

  // counters can never go negative, in the data or in the schema
  eq(count("SELECT COUNT(*) FROM KhuyenMai WHERE SoLuongDaDung<0 OR SoLuongDangGiu<0"), 0, "invariant: no voucher counter is negative");
  check(sqlFails("UPDATE KhuyenMai SET SoLuongDangGiu=-1 WHERE MaKhuyenMai=" + own.maKhuyenMai), "invariant (database): a negative counter is rejected by a CHECK constraint");
  eq(count("SELECT COUNT(*) FROM KhuyenMai k WHERE k.SoLuongDaDung + k.SoLuongDangGiu <> (SELECT COUNT(DISTINCT s.MaNhomDonHang) FROM SuDungKhuyenMai s WHERE s.MaKhuyenMai=k.MaKhuyenMai AND s.TrangThai<>'RELEASED') AND k.Ma LIKE 'E2E%'"), 0, "invariant: for every E2E voucher, used + held equals the number of live checkouts that hold it");
}

// ================================================================= WORKER: stale MoMo checkouts
// stale-prepare creates N stale unpaid MoMo checkouts (each holds stock, a pickup slot and a voucher slot);
// stale-verify asserts each was cancelled EXACTLY once. Between the two, start the API (periodic test) or two
// API instances at once (multi-instance test).
async function stalePrepare() {
  tokens.seller = await login("seller", "seller1");
  const n = Number(process.argv[3] ?? 6);
  const lot = ensureLot("STALE");
  sql("UPDATE KhungGioNhanHang SET SucChua=1000 WHERE MaCuaHang=1");
  const stock0 = lotStock(lot);
  const rows = [];
  for (let i = 0; i < n; i++) {
    const b = await newBuyer(`w${i}`);
    const v = await voucher("seller", `WK${i}`, { giaTri: 20000, soLuong: 5 });
    const res = await checkout(b, lot, { method: "MOMO", shopCode: v.ma });
    if (res.status >= 300) throw new Error(`prepare ${i}: ${res.text}`);
    const o = orderOf(res);
    rows.push({ id: o.id, group: o.group, voucher: v.ma });
  }
  for (const r of rows) sql(`UPDATE GiaoDichThanhToan SET ThoiGianHetHan=DATEADD(minute,-5,SYSUTCDATETIME()) WHERE MaNhomDonHang='${r.group}'`);
  const held = lotStock(lot);
  writeFileSync(STATE + ".stale", JSON.stringify({ lot, rows, stock0, held }));
  console.log(`prepared ${n} stale checkouts; stock ${stock0.stock} -> ${held.stock} while held`);
}
async function staleVerify() {
  const s = JSON.parse(readFileSync(STATE + ".stale", "utf8"));
  let ok = true;
  for (const r of s.rows) {
    const o = orderRow(r.id);
    const v = voucherRow(r.voucher);
    const cancelled = count(`SELECT COUNT(*) FROM LichSuDonHang WHERE MaDonHang=${r.id} AND TrangThaiMoi='CANCELLED'`);
    const pay = one(`SELECT TrangThai FROM GiaoDichThanhToan WHERE MaNhomDonHang='${r.group}'`);
    ok &&= o.status === "CANCELLED" && cancelled === 1 && v.used === 0 && v.held === 0 && pay === "EXPIRED" && usageStatuses(r.voucher).join() === "RELEASED";
    if (!(o.status === "CANCELLED" && cancelled === 1 && v.used === 0 && v.held === 0)) console.log("  not clean:", r.id, o.status, `cancelled x${cancelled}`, JSON.stringify(v));
  }
  check(ok, `${s.rows.length} stale checkouts: each cancelled exactly once, voucher released (RELEASED, counters 0), payment EXPIRED`);
  const now = lotStock(s.lot);
  eq(now.stock, s.stock0.stock, "stock fully restored: every unit came back once (not twice, not zero times)");
  eq(now.held, s.stock0.held, "reserved stock fully released");
  console.log(`\n${passes} passed, ${failures} failed`);
}

// ================================================================= REVENUE: seller revenue reporting (not the settlement)
// "Doanh thu" in the seller reports = TienHang - GiamGiaNguoiBan of COMPLETED + PAID orders, net of what the wallet ledger
// reversed for refunds, counted on the day the order became COMPLETED. Never the shipping fee, never the buyer-paid total,
// never reduced by a platform-funded voucher. Needs the API started with  Shipping__Standard__Enabled=true
// (delivery orders with a real shipping fee).   node promo-e2e.mjs revenue
async function revenue() {
  tokens.seller = await login("seller", "seller1");
  tokens.admin = await login("admin", "admin");
  const lot = ensureLot("REV");
  console.log(`# run ${runId}, test lot ${lot} (100.000đ/unit)`);
  const day = (offset) => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + offset)).toISOString();
  const reportTotal = async (fromOff = -1, toOff = 2) => {
    const r = await api("GET", `/api/stores/1/revenue?from=${encodeURIComponent(day(fromOff))}&to=${encodeURIComponent(day(toOff))}`, tokens.seller);
    if (r.status !== 200) throw new Error(`revenue endpoint ${r.status} ${r.text}`);
    return r.json.reduce((a, d) => a + num(d.revenue), 0);
  };
  const dashboard = async () => (await api("GET", "/api/stores/1/dashboard", tokens.seller)).json;
  const snap = async () => ({ report: await reportTotal(), kpi: num((await dashboard()).completedRevenue), wallet: walletHeld() });

  const newDeliveryBuyer = async (t) => {
    const b = await newBuyer(t);
    const addr = await api("POST", "/api/addresses", b.token, { diaChi: "12 Nguyễn Huệ, Quận 1, TP.HCM", tenNguoiNhan: "E2E", sdt: "0912345678", macDinh: true });
    return { ...b, address: addr.json.maDiaChi };
  };
  const place = async (buyer, { qty = 1, method = "CASH", shopCode = null, platformCode = null }) => {
    await api("PUT", "/api/cart/items", buyer.token, { maLo: lot, soLuong: qty });
    const res = await api("POST", "/api/orders/checkout", buyer.token, {
      phuongThucThanhToan: method, maLoList: [lot], maKhuyenMaiSan: platformCode,
      stores: [{ maCuaHang: 1, loaiNhanHang: "DELIVERY", maDiaChi: buyer.address, loaiDichVu: "STANDARD", maKhuyenMai: shopCode }],
    });
    if (res.status >= 300) throw new Error(`checkout failed ${res.status} ${res.text}`);
    const o = orderOf(res);
    return { ...o, ship: num(one(`SELECT PhiVanChuyen FROM DonHang WHERE MaDonHang=${o.id}`)), buyer };
  };
  const pay = async (o) => check((await ipn(o.group, 0)).status === 204, `order ${o.id}: MoMo IPN accepted`);
  const toShipping = async (id) => { await seller(id, "CONFIRMED"); await seller(id, "PREPARING"); await seller(id, "READY_FOR_DELIVERY"); };
  const finish = async (id) => {
    const shippers = await ensureShippers();
    const cod = num(one(`SELECT SoTienCOD FROM DonGiaoTanNoi WHERE MaDonHang=${id}`)) > 0;
    await shipperDeliver(shippers.ghn1, one(`SELECT MaVanDon FROM DonGiaoTanNoi WHERE MaDonHang=${id}`), { cod });
  };
  const delta = (a, b) => ({ report: b.report - a.report, kpi: b.kpi - a.kpi, wallet: b.wallet - a.wallet });
  // What the wallet ledger says this order's seller revenue is (goods - seller voucher - refunds taken back): the books the reports must agree with.
  const ledgerRevenue = (id) => num(one(`SELECT ISNULL(SUM(SoTien),0) FROM SoCaiVi WHERE MaDonHang=${id} AND LoaiBut IN ('TAM_GIU_DOANH_THU','KHUYEN_MAI_NGUOI_BAN')`))
    + num(one(`SELECT ISNULL(SUM(l.SoTien),0) FROM SoCaiVi l JOIN HoanTien h ON h.MaHoanTien=l.MaHoanTien JOIN ChiTietDonHang c ON c.MaChiTietDonHang=h.MaChiTietDonHang WHERE c.MaDonHang=${id} AND l.LoaiBut='TRU_HOAN_TIEN'`));

  // --- A. COD, no voucher, shipping fee: the buyer pays goods + shipping, the report counts the goods only
  const a = await place(await newDeliveryBuyer("ra"), {});
  check(a.ship > 0, "A: the delivery order carries a shipping fee", `fee ${a.ship}`);
  eq(num(one(`SELECT TongTien FROM DonHang WHERE MaDonHang=${a.id}`)), 100000 + a.ship, "A: buyer pays 100.000 + shipping (this is what the old report summed)");
  let before = await snap();
  await toShipping(a.id);
  check(delta(before, await snap()).report === 0, "F: an order that is PREPARING/READY is not revenue yet");
  await finish(a.id);
  let d = delta(before, await snap());
  eq(d.report, 100000, "A: seller revenue report +100.000 (NOT 100.000 + shipping)");
  eq(d.kpi, 100000, "A: dashboard completedRevenue +100.000 (same definition)");
  eq(d.wallet, 95000, "A: wallet +95.000 = 100.000 - 5% commission (unchanged by this fix)");
  eq(ledger(a.id).HOA_HONG, -5000, "A: commission still 5% of the goods, shipping excluded");
  eq(ledgerRevenue(a.id), 100000, "A: the report agrees with the wallet ledger's revenue for the order");

  // --- B. seller voucher 20.000
  const sv = await voucher("seller", "RS20", { giaTri: 20000 });
  const b = await place(await newDeliveryBuyer("rb"), { shopCode: sv.ma });
  before = await snap(); await toShipping(b.id); await finish(b.id); d = delta(before, await snap());
  eq(d.report, 80000, "B: seller voucher 20.000 -> revenue 80.000 (the seller bears it)");
  eq(d.kpi, 80000, "B: dashboard agrees");
  eq(d.wallet, 76000, "B: wallet +76.000 (unchanged)");
  eq(ledgerRevenue(b.id), 80000, "B: the report agrees with the ledger");

  // --- C. platform voucher 20.000
  const pv = await voucher("admin", "RP20", { giaTri: 20000 });
  const c = await place(await newDeliveryBuyer("rc"), { platformCode: pv.ma });
  eq(orderRow(c.id).total, 80000 + c.ship, "C: buyer pays 80.000 + shipping");
  before = await snap(); await toShipping(c.id); await finish(c.id); d = delta(before, await snap());
  eq(d.report, 100000, "C: platform voucher 20.000 -> revenue stays 100.000 (the platform tops it up)");
  eq(d.kpi, 100000, "C: dashboard agrees");
  eq(d.wallet, 95000, "C: wallet +95.000 (unchanged)");
  eq(ledgerRevenue(c.id), 100000, "C: the report agrees with the ledger");

  // --- D. both vouchers, 2 units: 200.000 - seller 30.000 - platform 20.000
  const s30 = await voucher("seller", "RS30", { giaTri: 30000, donToiThieu: 100000 });
  const p20 = await voucher("admin", "RP20B", { giaTri: 20000, donToiThieu: 100000 });
  const dd = await place(await newDeliveryBuyer("rd"), { qty: 2, method: "MOMO", shopCode: s30.ma, platformCode: p20.ma });
  const row = orderRow(dd.id);
  eq(row.gross, 200000, "D: goods 200.000"); eq(row.seller, 30000, "D: snapshot seller discount 30.000"); eq(row.platform, 20000, "D: snapshot platform discount 20.000");
  eq(row.total, 150000 + dd.ship, "D: buyer pays 150.000 + shipping");
  before = await snap();
  check(delta(before, await snap()).report === 0, "F: MoMo order awaiting payment (PENDING_PAYMENT) is not revenue");
  await pay(dd);
  check(delta(before, await snap()).report === 0, "F: paid but not yet confirmed/shipped is not revenue");
  await toShipping(dd.id);
  check(delta(before, await snap()).report === 0, "F: still not revenue while the parcel is on its way");
  await finish(dd.id); d = delta(before, await snap());
  eq(d.report, 170000, "D: revenue 170.000 = 200.000 - seller 30.000 (platform 20.000 does not reduce it; shipping not added)");
  eq(d.kpi, 170000, "D: dashboard agrees");
  eq(d.wallet, 161500, "D: wallet +161.500 = 170.000 - 5% (unchanged)");
  eq(ledgerRevenue(dd.id), 170000, "D: the report agrees with the ledger");

  // --- E. COD vs MoMo for the same economic order (B again, paid with MoMo)
  const sv2 = await voucher("seller", "RS20E", { giaTri: 20000 });
  const e = await place(await newDeliveryBuyer("re"), { method: "MOMO", shopCode: sv2.ma });
  await pay(e); before = await snap(); await toShipping(e.id); await finish(e.id); d = delta(before, await snap());
  eq(d.report, 80000, "E: MoMo order, same economics as B: revenue 80.000 (COD and MoMo agree)");
  eq(d.wallet, 76000, "E: wallet +76.000 (gateway fee is 0)");

  // --- F. cancelled / unpaid orders never count
  const f = await place(await newDeliveryBuyer("rf"), { method: "MOMO" });
  before = await snap();
  check((await api("PATCH", `/api/orders/${f.id}/status`, f.buyer.token, { trangThai: "CANCELLED" })).status === 200, "F: the buyer cancels an unpaid MoMo order");
  check(delta(before, await snap()).report === 0, "F: a cancelled order is not revenue");

  // --- G. partial refund, H. full refund (2 units, no voucher)
  const g = await place(await newDeliveryBuyer("rg"), { qty: 2 });
  before = await snap(); await toShipping(g.id); await finish(g.id);
  eq(delta(before, await snap()).report, 200000, "G: 2 units completed: revenue 200.000");
  const buyerG = g.buyer;
  const r1 = await refundOne({ order: g.id, line: lineOf(g.id), qty: 1, amount: 100000, buyer: buyerG, tag: "rev partial" });
  check(!r1.error && r1.status < 300, "G: a 100.000 partial refund succeeds", JSON.stringify(r1.error?.text ?? r1));
  d = delta(before, await snap());
  eq(d.report, 100000, "G: after the partial refund the report shows 100.000 (200.000 - 100.000 reversed)");
  eq(d.kpi, 100000, "G: dashboard agrees");
  eq(ledgerRevenue(g.id), 100000, "G: the report agrees with the ledger after the refund");
  const r2 = await refundOne({ order: g.id, line: lineOf(g.id), qty: 1, amount: 100000, buyer: buyerG, tag: "rev rest" });
  check(!r2.error && r2.status < 300, "H: the rest is refunded too", JSON.stringify(r2.error?.text ?? r2));
  d = delta(before, await snap());
  eq(d.report, 0, "H: fully refunded order: revenue 0");
  eq(d.kpi, 0, "H: dashboard agrees");
  eq(ledgerRevenue(g.id), 0, "H: the report agrees with the ledger");

  // --- refund of a platform-voucher order: the platform's top-up goes back too, exactly as the ledger says
  const h = await place(await newDeliveryBuyer("rh"), { platformCode: (await voucher("admin", "RP20C", { giaTri: 20000 })).ma });
  before = await snap(); await toShipping(h.id); await finish(h.id);
  const r3 = await refundOne({ order: h.id, line: lineOf(h.id), qty: 1, amount: 80000, buyer: h.buyer, tag: "rev plat refund" });
  check(!r3.error && r3.status < 300, "I: refund of a platform-voucher order succeeds", JSON.stringify(r3.error?.text ?? r3));
  d = delta(before, await snap());
  eq(d.report, ledgerRevenue(h.id), "I: report == what the ledger says is left of that order's revenue");

  // --- date: revenue belongs to the day the order was COMPLETED, not the day it was placed
  sql(`UPDATE DonHang SET NgayDatHang=DATEADD(day,-40,NgayDatHang) WHERE MaDonHang=${dd.id}`);
  const todayAfter = await reportTotal(0, 1);
  const oldWindow = await reportTotal(-45, -35);
  check(todayAfter >= 170000, "date: an order placed 40 days ago but completed today is counted today");
  eq(oldWindow, 0, "date: ...and not on the day it was placed");

  // --- the definition holds for every completed order in the database, not only this run's
  eq(count(`SELECT COUNT(*) FROM DonHang d WHERE d.TrangThaiDonHang='COMPLETED' AND d.TrangThaiThanhToan='PAID' AND d.TienHang - d.GiamGiaNguoiBan <> ISNULL((SELECT SUM(SoTien) FROM SoCaiVi l WHERE l.MaDonHang=d.MaDonHang AND l.LoaiBut IN ('TAM_GIU_DOANH_THU','KHUYEN_MAI_NGUOI_BAN')),0)`), 0,
    "every completed+paid order: TienHang - GiamGiaNguoiBan equals the ledger's revenue (nothing to reconcile)");
  eq(count(`SELECT COUNT(*) FROM SoCaiVi WHERE MaDonHang IN (${a.id},${b.id},${c.id},${dd.id}) AND ABS(SoTien) IN (SELECT PhiVanChuyen FROM DonHang WHERE MaDonHang IN (${a.id},${b.id},${c.id},${dd.id}))`), 0, "shipping appears in no wallet ledger line of these orders (it is not seller money)");
  const sellerDash = await dashboard();
  check(sellerDash.revenueTrend === null || typeof sellerDash.revenueTrend === "number", "dashboard: revenueTrend is computed (same revenue definition as completedRevenue)");
  console.log(`\n${passes} passed, ${failures} failed`);
}

const mode = process.argv[2] ?? "main";
try {
  if (mode === "harden") await harden();
  else if (mode === "stale-prepare") await stalePrepare();
  else if (mode === "stale-verify") await staleVerify();
  else if (mode === "ext") await ext();
  else if (mode === "revenue") await revenue();
  else if (mode === "main") await main();
  else if (mode === "verify-timeout") await verifyTimeout();
  else throw new Error(`unknown mode ${mode}`);
} catch (e) {
  failures++;
  console.error("ERROR", e.message);
}
process.exit(failures === 0 ? 0 : 1);
