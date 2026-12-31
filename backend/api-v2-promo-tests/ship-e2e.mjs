// End-to-end checks for the shipper workflow (workflow version 2). Drives the RUNNING api-v2 over HTTP (and the
// carrier simulator on :5100 for the outbox cases) and reads the books straight from the local SQL Server.
//
//   node ship-e2e.mjs            all cases
//
// Needs: API on :5099 started with ASPNETCORE_ENVIRONMENT=Development and ShippingSimulation__AllowProofBypass=true,
// the simulator on :5100 (MANUAL), seller1/seller2/admin with the seed password, `sqlcmd` on PATH.
// Everything it creates is tagged E2E and lives in the LOCAL database only.
import { randomUUID, createHmac } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
const localEnv = new URL("../api-v2/.env", import.meta.url);
if (existsSync(localEnv)) process.loadEnvFile(localEnv);
const shippingWebhookSecret = process.env.SHIPPING_WEBHOOK_SECRET || process.env.Shipping__WebhookSecret;
if (!shippingWebhookSecret) throw new Error("Configure Shipping__WebhookSecret in backend/api-v2/.env before shipping E2E tests.");
import {
  api, sql, one, num, login, PASSWORD, SHIPPER_PASSWORD, ensureShippers, sellerReady, shipmentOf, carrierCode, carrierEvent, carrierGet, carrierHeaders,
  JPEG, PNG, WEBP, proofForm, shipperDeliver, simulatorDeliver,
} from "./ship-lib.mjs";

let passes = 0, failures = 0;
const check = (ok, name, detail = "") => {
  if (ok) { passes++; console.log(`PASS ${name}`); } else { failures++; console.log(`FAIL ${name}${detail ? "  -> " + detail : ""}`); }
};
const eq = (a, b, name) => check(Number(a) === Number(b), `${name} (got ${Number(a).toLocaleString("en")}, want ${Number(b).toLocaleString("en")})`);
const is = (a, b, name) => check(a === b, `${name} (got ${a}, want ${b})`);
const section = (t) => console.log(`\n# ${t}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIM = "http://localhost:5100";
const SETTINGS = new URL("../api-v2/appsettings.json", import.meta.url);
function killPort(port) { execFileSync("powershell", ["-NoProfile", "-c", `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | % { Stop-Process -Id $_.OwningProcess -Force }`]); }
function startSim() {
  const child = spawn("dotnet", ["run", "--no-build", "--no-launch-profile"], { cwd: new URL("../../expiring-items-shipping/", import.meta.url), env: { ...process.env, ASPNETCORE_ENVIRONMENT: "Development" }, detached: true, stdio: "ignore" });
  child.unref();
}

// ---------------------------------------------------------------- fixtures
const runId = Date.now().toString(36).toUpperCase().slice(-6);
let seq = 0;
async function newBuyer(tag) {
  const username = `e2es${runId.toLowerCase()}${tag}${++seq}`;
  const reg = await api("POST", "/api/auth/register/buyer", null, { username, password: PASSWORD, fullName: `E2E ship ${tag}`, email: `${username}@test.com`, phoneNumber: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` });
  if (reg.status >= 300) throw new Error(`register failed ${reg.status} ${reg.text}`);
  const token = await login("buyer", username);
  const addr = await api("POST", "/api/addresses", token, { diaChi: "12 Nguyễn Huệ, Quận 1, TP.HCM", tenNguoiNhan: `Khách ${tag}`, sdt: "0912345678", macDinh: true });
  if (addr.status >= 300) throw new Error(`address failed ${addr.status} ${addr.text}`);
  return { username, token, address: addr.json.maDiaChi, id: num(one(`SELECT MaNguoiMua FROM NguoiMua WHERE TaiKhoan='${username}'`)) };
}
// Each run gets its own lot, so stock assertions never depend on what another suite did before.
function ensureLot() {
  const src = num(one(`SELECT TOP 1 l.MaLo FROM LoSanPham l JOIN SanPham p ON p.MaSanPham=l.MaSanPham WHERE p.MaCuaHang=1 AND p.GiaGoc>=150000 AND l.TrangThai='ACTIVE' ORDER BY l.MaLo`));
  return num(one(`INSERT INTO LoSanPham (MaSanPham, MaLoCuaNguoiBan, DonViTinh, NgayNhap, HanSuDung, SoLuongNhap, SoLuongTon, SoLuongDaGiu, PhanTramGiamToiThieu, PhanTramGiamToiDa, GiaBanThuCong, TuDongDieuChinhGia, LaGiaiCuuTrongNgay, MucDoCanHan, TrangThai)
    OUTPUT inserted.MaLo SELECT MaSanPham, 'E2E-SHIP-${runId}', DonViTinh, DATEADD(day,-1,SYSUTCDATETIME()), DATEADD(day,40,SYSUTCDATETIME()), 1000, 1000, 0, 10, 50, 100000, 0, 0, 'NORMAL', 'ACTIVE' FROM LoSanPham WHERE MaLo=${src}`));
}
function ipn(group, resultCode = 0) {
  const [r] = sql(`SELECT MaDonHangDoiTac, MaYeuCau, SoTien FROM GiaoDichThanhToan WHERE MaNhomDonHang='${group}'`);
  const cfg = JSON.parse(readFileSync(SETTINGS, "utf8").replace(/^﻿/, "")).MoMoV2;
  const body = { partnerCode: cfg.PartnerCode, orderId: r[0], requestId: r[1], amount: num(r[2]), orderInfo: `StillGood ${group}`, orderType: "momo_wallet", transId: Math.floor(Math.random() * 1e12), resultCode, message: resultCode === 0 ? "Successful." : "Declined", payType: "qr", responseTime: Date.now(), extraData: "" };
  const raw = `accessKey=${cfg.AccessKey}&amount=${body.amount}&extraData=${body.extraData}&message=${body.message}&orderId=${body.orderId}&orderInfo=${body.orderInfo}&orderType=${body.orderType}&partnerCode=${body.partnerCode}&payType=${body.payType}&requestId=${body.requestId}&responseTime=${body.responseTime}&resultCode=${body.resultCode}&transId=${body.transId}`;
  body.signature = createHmac("sha256", cfg.SecretKey).update(raw).digest("hex");
  return api("POST", "/api/payments/momo-ipn", null, body);
}

let T = {}, S = {}, lot;
const orderRow = (id) => { const [r] = sql(`SELECT TongTien, PhiVanChuyen, TrangThaiDonHang, TrangThaiThanhToan, TienHang, GiamGia FROM DonHang WHERE MaDonHang=${id}`); return { total: num(r[0]), fee: num(r[1]), status: r[2], pay: r[3], goods: num(r[4]), discount: num(r[5]) }; };
const shipRow = (id) => { const [r] = sql(`SELECT PhiVanChuyen, SoTienCOD, DaThuCOD, ISNULL(SoTienDaThu,-1), SoLanGiao, PhienBanQuyTrinh, ISNULL(ThoiGianHoanVe,''), ISNULL(ThoiGianXacNhanNhanHoan,'') FROM DonGiaoTanNoi WHERE MaDonHang=${id}`); return { fee: num(r[0]), cod: num(r[1]), collected: r[2] === "1", collectedAmount: num(r[3]), attempts: num(r[4]), version: num(r[5]), arrived: r[6] !== "", confirmed: r[7] !== "" }; };
const histCount = (id, where = "1=1") => num(one(`SELECT COUNT(*) FROM LichSuVanChuyen WHERE MaDonHang=${id} AND ${where}`));
const ledgerRows = (id) => num(one(`SELECT COUNT(*) FROM SoCaiVi WHERE MaDonHang=${id}`));
const noticeCount = (buyerOrSeller, userId, loai, order) => num(one(`SELECT COUNT(*) FROM ThongBao WHERE VaiTroNhan='${buyerOrSeller}' AND MaNguoiNhan=${userId} AND Loai='${loai}' AND DuLieu LIKE '%' + CHAR(34) + 'maDonHang' + CHAR(34) + ':${order}[,}]%'`));
const lotRow = () => { const [r] = sql(`SELECT SoLuongTon, SoLuongDaGiu FROM LoSanPham WHERE MaLo=${lot}`); return { stock: num(r[0]), held: num(r[1]) }; };

// Place a delivery order. method CASH|MOMO. Returns ids; never advances it.
async function place(buyer, { method = "CASH", qty = 1, service = "STANDARD", voucher = null } = {}) {
  await api("PUT", "/api/cart/items", buyer.token, { maLo: lot, soLuong: qty });
  const res = await api("POST", "/api/orders/checkout", buyer.token, { phuongThucThanhToan: method, maLoList: [lot], stores: [{ maCuaHang: 1, loaiNhanHang: "DELIVERY", maDiaChi: buyer.address, loaiDichVu: service, maKhuyenMai: voucher }] });
  if (res.status >= 300) throw new Error(`checkout failed ${res.status} ${res.text}`);
  const o = res.json.orders[0];
  if (method === "MOMO") { const r = await ipn(res.json.maNhomDonHang); if (r.status !== 204) throw new Error(`ipn failed ${r.status} ${r.text}`); }
  return { id: o.maDonHang, group: res.json.maNhomDonHang, buyer, ...shipmentOf(o.maDonHang) };
}
async function ready(buyer, opts) {
  const o = await place(buyer, opts);
  await sellerReady(T.seller, o.id);
  return { ...o, ...shipmentOf(o.id) };
}
const act = (shipper, van, action, extra = {}, key = randomUUID()) =>
  api("POST", `/api/shipper/shipments/${van}/actions`, shipper.token, { action, ...extra }, { "Idempotency-Key": key });
const step = async (shipper, van, ...actions) => { for (const a of actions) { const r = await act(shipper, van, a); if (r.status >= 300) throw new Error(`${a} failed ${r.status} ${r.text}`); } };
const upload = (shipper, van, buf = JPEG, name = "p.jpg", type = "image/jpeg") => api("POST", `/api/shipper/shipments/${van}/proof`, shipper.token, proofForm(buf, name, type));
// An order that is OUT_FOR_DELIVERY with `shipper`.
async function outForDelivery(buyer, shipper, opts) {
  const o = await ready(buyer, opts);
  await step(shipper, o.van, "ACCEPT", "PICKUP", "START_TRANSIT", "START_DELIVERY");
  return o;
}
async function cleanLeftovers() {
  sql(`UPDATE LanGiaoHang SET KetQua='FAILED', MaLyDo='OTHER', KetThucLuc=SYSUTCDATETIME() WHERE KetQua='IN_PROGRESS' AND MaShipper IN (SELECT MaShipper FROM NguoiGiaoHang WHERE TaiKhoan LIKE 'e2e[_]%')`);
  sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='CANCELLED' WHERE MaShipper IN (SELECT MaShipper FROM NguoiGiaoHang WHERE TaiKhoan LIKE 'e2e[_]%') AND TrangThaiVanChuyen NOT IN ('DELIVERED','RETURNED','CANCELLED')`);
}
const fresh = async (tag) => newBuyer(tag);

// ================================================================= MAIN
async function main() {
  await cleanLeftovers();
  lot = ensureLot();
  S = await ensureShippers();
  T = { seller: await login("seller", "seller1"), seller2: await login("seller", "seller2"), admin: await login("admin", "admin") };
  const cfg = JSON.parse(readFileSync(SETTINGS, "utf8").replace(/^﻿/, ""));
  const buyer = await fresh("a");
  const other = await fresh("b");

  // ------------------------------------------------------------ 1. checkout snapshot
  section("1. Checkout snapshots the shipping fee and COD; nothing is sent to a carrier yet");
  const cash = await place(buyer, { method: "CASH" });
  const rc = orderRow(cash.id), sc = shipRow(cash.id);
  check(sc.version === 2, "new delivery shipments use workflow version 2");
  check(cash.status === "WAITING_ASSIGNMENT" && cash.carrier > 0 && cash.van?.length === 16, "starts WAITING_ASSIGNMENT with a carrier and a tracking code", JSON.stringify(cash));
  eq(sc.fee, 15000, "fee fixed at checkout (STANDARD, default 5 km tier, 500 g = 15.000)");
  eq(rc.fee, sc.fee, "the order carries the same fee");
  eq(rc.total, rc.goods - rc.discount + sc.fee, "order total = goods - discount + fee");
  eq(sc.cod, rc.total, "COD = the whole order total, shipping fee included");
  eq(num(one(`SELECT TongThanhToan FROM NhomDonHang WHERE MaNhomDonHang='${cash.group}'`)), rc.total, "payment group total matches the order");
  eq(num(one(`SELECT COUNT(*) FROM HopThuDiVanChuyen WHERE MaDonHang=${cash.id}`)), 0, "no outbox row and no carrier call before the shop marks the goods ready");
  check(histCount(cash.id) === 1, "one 'created' history row");
  const exp = await place(buyer, { method: "CASH", service: "EXPRESS" });
  eq(shipRow(exp.id).fee, 28000, "EXPRESS fee (20.000 + 2 x 4.000)");

  // ------------------------------------------------------------ 2. B10 : MoMo includes the fee and nothing changes later
  section("2. MoMo order: the fee is inside the amount the buyer pays, and is not re-priced later (B10)");
  const momo = await place(buyer, { method: "MOMO" });
  const rm = orderRow(momo.id), sm = shipRow(momo.id);
  eq(rm.total, rm.goods - rm.discount + sm.fee, "MoMo order total includes the shipping fee");
  eq(num(one(`SELECT SoTien FROM GiaoDichThanhToan WHERE MaNhomDonHang='${momo.group}'`)), rm.total, "MoMo charge = goods + fee");
  eq(sm.cod, 0, "a prepaid (MoMo) order has no COD");
  check(rm.pay === "PAID", "paid via the signed IPN");
  const manual = await api("POST", "/api/shipping/shipments", T.seller, { maDonHang: momo.id, trongLuongGram: 3000, maDVVC: momo.carrier });
  check(manual.status === 200, "re-sending the carrier that is already set is accepted as a no-op", manual.text.slice(0, 120));
  eq(num(one(`SELECT TrongLuongGram FROM DonGiaoTanNoi WHERE MaDonHang=${momo.id}`)), 500, "...and the weight fixed at checkout is not overwritten by the request (3000 ignored)");
  const after = orderRow(momo.id);
  eq(after.total, rm.total, "manual shipment creation does not change the order total");
  eq(shipRow(momo.id).fee, sm.fee, "...nor the shipment fee");
  check(shipmentOf(momo.id).status === "WAITING_ASSIGNMENT", "...nor does it assign anyone");

  // ------------------------------------------------------------ 3. seller cannot self-declare
  section("3. The seller cannot declare handoff or delivery");
  await api("PATCH", `/api/orders/${cash.id}/status`, T.seller, { trangThai: "CONFIRMED" });
  await api("PATCH", `/api/orders/${cash.id}/status`, T.seller, { trangThai: "PREPARING" });
  const early = await api("POST", `/api/shipper/shipments/${cash.van}/actions`, S.ghn1.token, { action: "ACCEPT" }, { "Idempotency-Key": randomUUID() });
  eq(early.status, 409, "a shipper cannot accept a parcel that is not ready yet");
  const rdy = await api("PATCH", `/api/orders/${cash.id}/status`, T.seller, { trangThai: "READY_FOR_DELIVERY" });
  check(rdy.status < 300, "seller marks the goods ready");
  check(orderRow(cash.id).status === "READY_FOR_DELIVERY" && shipmentOf(cash.id).status === "READY_FOR_PICKUP", "order READY_FOR_DELIVERY and shipment READY_FOR_PICKUP together");
  for (const to of ["SHIPPING", "COMPLETED", "RETURN_PENDING", "RETURNED"]) {
    const r = await api("PATCH", `/api/orders/${cash.id}/status`, T.seller, { trangThai: to });
    check(r.status === 409 || r.status === 403, `seller cannot move the order to ${to} (got ${r.status})`);
  }
  const bd = await api("PATCH", `/api/orders/${cash.id}/status`, buyer.token, { trangThai: "COMPLETED" });
  check(bd.status >= 400, `buyer cannot complete the order (got ${bd.status})`);
  eq(num(one(`SELECT COUNT(*) FROM HopThuDiVanChuyen WHERE MaDonHang=${cash.id} AND Loai='CARRIER_REGISTER'`)), 1, "marking ready queued exactly one carrier registration (outbox)");

  // ------------------------------------------------------------ 4. authorization
  section("4. Authorization");
  const van = cash.van;
  eq((await api("POST", `/api/shipper/shipments/${van}/actions`, null, { action: "ACCEPT" })).status, 401, "no token -> 401");
  eq((await act({ token: buyer.token }, van, "ACCEPT")).status, 403, "a buyer cannot use the shipper API");
  eq((await act({ token: T.seller }, van, "ACCEPT")).status, 403, "a seller cannot use the shipper API");
  eq((await act({ token: T.admin }, van, "ACCEPT")).status, 403, "an admin cannot accept as a shipper");
  eq((await act(S.ghtk1, van, "ACCEPT")).status, 403, "a shipper of ANOTHER carrier cannot accept the parcel");
  eq((await api("GET", `/api/shipper/shipments/${van}`, S.ghtk1.token)).status, 403, "...nor read it");
  eq((await api("GET", "/api/shipper/me", buyer.token)).status, 403, "buyer token on /shipper/me -> 403");
  eq((await act(S.ghn1, "DOESNOTEXIST", "ACCEPT")).status, 404, "unknown tracking code -> 404");
  eq((await act(S.ghn1, van, "MARK_READY")).status, 400, "a shipper cannot send MARK_READY");
  eq((await act(S.ghn1, van, "CANCEL")).status, 400, "a shipper cannot send CANCEL");
  eq((await act(S.ghn1, van, "COMPLETE_RETURN")).status, 400, "a shipper cannot send COMPLETE_RETURN");
  eq((await act(S.ghn1, van, "TELEPORT")).status, 400, "unknown action -> 400");
  const bad = await api("POST", `/api/shipper/shipments/${van}/actions`, S.ghn1.token, { action: "ACCEPT" }, { "Idempotency-Key": "not-a-guid" });
  eq(bad.status, 400, "malformed Idempotency-Key -> 400");
  eq((await api("POST", `/api/dispatch/shipments/${van}/assign`, S.ghn1.token, { shipperId: S.ghn2.id })).status, 403, "a plain shipper cannot assign others");
  eq((await api("GET", "/api/dispatch/shippers", S.ghn1.token)).status, 403, "...nor list the carrier's shippers");
  eq((await api("POST", "/api/admin/shippers", S.ghn1.token, {})).status, 403, "a shipper cannot create shipper accounts");
  eq((await api("GET", `/api/shipping/orders/${cash.id}/shipment`, other.token)).status, 404, "another buyer cannot read the shipment");
  eq((await api("GET", `/api/shipping/orders/${cash.id}/shipment`, T.seller2)).status, 404, "another shop cannot read the shipment");
  const own = await api("GET", `/api/shipping/orders/${cash.id}/shipment`, buyer.token);
  check(own.status === 200 && own.json.maVanDon === van, "the buyer reads their own shipment");
  check(!/khoaLuuTru|sha256|ghiChuNoiBo|matKhau/i.test(own.text), "the shipment view carries no storage key, hash, internal note or password");

  // ------------------------------------------------------------ 5. one winner
  section("5. Two shippers accept the same parcel at once -> exactly one wins");
  const [a1, a2] = await Promise.all([act(S.ghn1, van, "ACCEPT"), act(S.ghn2, van, "ACCEPT")]);
  const wins = [a1, a2].filter((r) => r.status === 200).length;
  eq(wins, 1, "exactly one ACCEPT succeeds");
  check([a1, a2].some((r) => r.status === 409), "the other gets 409", `${a1.status} ${a2.status}`);
  const winner = a1.status === 200 ? S.ghn1 : S.ghn2, loser = winner === S.ghn1 ? S.ghn2 : S.ghn1;
  eq(shipmentOf(cash.id).shipper, winner.id, "the parcel belongs to the winner");
  eq(histCount(cash.id, "TrangThai='ASSIGNED'"), 1, "one ASSIGNED history row");
  eq(noticeCount("SELLER", 1, "SHIPPER_NHAN_DON", cash.id), 1, "the shop is told once");
  eq((await act(loser, van, "PICKUP")).status, 403, "the loser cannot touch the parcel (403)");
  eq((await act(loser, van, "ACCEPT")).status, 409, "the loser cannot accept it again (409)");
  check(!(await api("GET", `/api/shipper/shipments/${van}`, loser.token)).text.includes("diaChiNhan") || (await api("GET", `/api/shipper/shipments/${van}`, loser.token)).status === 403, "the loser cannot read the parcel's addresses");

  // ------------------------------------------------------------ 6. order of events
  section("6. Illegal and out-of-order actions are refused");
  for (const a of ["COMPLETE_DELIVERY", "FAIL_DELIVERY", "START_DELIVERY", "START_TRANSIT", "RESCHEDULE", "START_RETURN", "ARRIVE_RETURN"])
    eq((await act(winner, van, a, { failureReason: "OTHER", rescheduleAt: new Date(Date.now() + 36e5).toISOString() })).status, 409, `ASSIGNED + ${a} -> 409`);
  is(shipmentOf(cash.id).status, "ASSIGNED", "the parcel is still ASSIGNED after all the refusals");
  // pickup moves the order to SHIPPING
  const keyPick = randomUUID();
  const p1 = await act(winner, van, "PICKUP", {}, keyPick);
  check(p1.status === 200 && orderRow(cash.id).status === "SHIPPING", "PICKUP -> PICKED_UP and the order is SHIPPING");
  eq((await act(winner, van, "PICKUP")).status, 409, "PICKUP again with a new key -> 409 (already picked up)");
  const p2 = await act(winner, van, "PICKUP", {}, keyPick);
  check(p2.status === 200 && p2.json.duplicate === true, "PICKUP again with the SAME key -> 200 duplicate, nothing re-applied");
  eq(histCount(cash.id, "TrangThai='PICKED_UP'"), 1, "one PICKED_UP history row");
  eq(noticeCount("BUYER", buyer.id, "DON_DANG_GIAO", cash.id), 1, "the buyer is told once");
  eq((await act(winner, van, "COMPLETE_DELIVERY", { codConfirmed: true })).status, 409, "PICKED_UP + COMPLETE_DELIVERY -> 409");
  await step(winner, van, "START_TRANSIT");
  eq((await act(winner, van, "START_TRANSIT")).status, 409, "IN_TRANSIT + START_TRANSIT -> 409");

  // ------------------------------------------------------------ 7. proof of delivery
  section("7. Proof of delivery: upload rules");
  eq((await upload(winner, van)).status, 409, "no photo upload while the parcel is not out for delivery");
  await step(winner, van, "START_DELIVERY");
  const att1 = shipRow(cash.id).attempts;
  eq(att1, 1, "starting delivery opens attempt 1");
  eq(num(one(`SELECT COUNT(*) FROM LanGiaoHang WHERE MaDonHang=${cash.id} AND KetQua='IN_PROGRESS'`)), 1, "exactly one attempt in progress");
  const noPhoto = await act(winner, van, "COMPLETE_DELIVERY", { codConfirmed: true });
  check(noPhoto.status === 409 && noPhoto.json?.code === "PROOF_REQUIRED", "COMPLETE_DELIVERY without a photo -> 409 PROOF_REQUIRED", noPhoto.text);
  eq((await upload(loser, van)).status, 403, "another shipper cannot upload to this parcel");
  eq((await api("POST", `/api/shipper/shipments/${van}/proof`, buyer.token, proofForm(JPEG))).status, 403, "a buyer cannot upload proof");
  eq((await upload(winner, van, Buffer.from("this is not an image, just text pretending to be one"), "x.jpg", "image/jpeg")).status, 415, "text renamed .jpg is refused (magic bytes)");
  eq((await upload(winner, van, Buffer.from("<?php echo 1; ?>"), "shell.php", "image/jpeg")).status, 415, "a script is refused");
  eq((await upload(winner, van, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), "a.svg", "image/svg+xml")).status, 415, "SVG is refused");
  eq((await upload(winner, van, PNG, "p.jpg", "image/jpeg")).status, 415, "a PNG declared as JPEG is refused (MIME mismatch)");
  eq((await upload(winner, van, Buffer.alloc(0), "e.jpg", "image/jpeg")).status, 400, "an empty file is refused");
  const big = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
  const tooBig = await upload(winner, van, big, "big.jpg", "image/jpeg");
  check(tooBig.status === 413 || tooBig.status === 400, `an oversized file is refused (got ${tooBig.status})`);
  eq(num(one(`SELECT COUNT(*) FROM BangChungGiaoHang WHERE MaDonHang=${cash.id}`)), 0, "nothing was stored by the refused uploads");
  const up1 = await upload(winner, van, JPEG, "../../../evil name.jpg", "image/jpeg");
  check(up1.status === 200 && up1.json.maBangChung > 0, "a real JPEG named with path tricks is accepted", up1.text);
  const key = one(`SELECT KhoaLuuTru FROM BangChungGiaoHang WHERE MaBangChung=${up1.json.maBangChung}`);
  check(new RegExp(`^pod/${cash.id}/[0-9a-f]{32}\\.jpg$`).test(key), "the storage key is generated by the server, not taken from the file name", key);
  const up2 = await upload(winner, van, JPEG);
  check(up2.status === 200 && up2.json.duplicate === true, "the same image twice is stored once (hash)");
  const up3 = await upload(winner, van, PNG, "a.png", "image/png");
  const up4 = await upload(winner, van, WEBP, "a.webp", "image/webp");
  check(up3.status === 200 && up4.status === 200, "PNG and WEBP are accepted");
  const proofId = up1.json.maBangChung;

  section("8. Proof of delivery: who may see the photo");
  const fetchProof = (tok) => fetch(`http://localhost:5099/api/shipping/proofs/${proofId}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
  const pb = await fetchProof(buyer.token);
  const bytes = Buffer.from(await pb.arrayBuffer());
  check(pb.status === 200 && pb.headers.get("content-type") === "image/jpeg" && bytes.equals(JPEG), "the buyer of the order sees the photo");
  check((pb.headers.get("cache-control") ?? "").includes("no-store") && pb.headers.get("x-content-type-options") === "nosniff", "served private, no-store, nosniff");
  eq((await fetchProof(T.seller)).status, 200, "the shop owner sees it");
  eq((await fetchProof(winner.token)).status, 200, "the assigned shipper sees it");
  eq((await fetchProof(T.admin)).status, 200, "an admin sees it");
  eq((await fetchProof(other.token)).status, 403, "another buyer -> 403");
  eq((await fetchProof(T.seller2)).status, 403, "another shop -> 403");
  eq((await fetchProof(loser.token)).status, 403, "another shipper -> 403");
  eq((await fetchProof(S.ghtk1.token)).status, 403, "a shipper of another carrier -> 403");
  eq((await fetchProof(null)).status, 401, "no token -> 401");
  eq((await fetch("http://localhost:5099/api/shipping/proofs/99999999", { headers: { Authorization: `Bearer ${T.admin}` } })).status, 404, "unknown proof -> 404");
  const direct = await fetch(`http://localhost:5099/App_Data/proofs/${key}`);
  check(direct.status === 404 || direct.status === 401, `the file is not reachable by URL (got ${direct.status})`);

  // ------------------------------------------------------------ COD + idempotent completion + settlement once
  section("9. COD, exactly-once completion and settlement");
  const sd = shipRow(cash.id);
  eq(sd.cod, rc.total, "COD amount to collect = order total");
  const noCod = await act(winner, van, "COMPLETE_DELIVERY", { codConfirmed: false });
  check(noCod.status === 409 && noCod.json?.code === "COD_NOT_CONFIRMED", "COMPLETE_DELIVERY without confirming the cash -> 409", noCod.text);
  check(!shipRow(cash.id).collected && orderRow(cash.id).status === "SHIPPING", "...and nothing changed");
  const doneKey = randomUUID();
  const forged = await api("POST", `/api/shipper/shipments/${van}/actions`, winner.token, { action: "COMPLETE_DELIVERY", codConfirmed: true, soTienDaThu: 1, soTienCOD: 1, trangThai: "DELIVERED" }, { "Idempotency-Key": doneKey });
  check(forged.status === 200, "COMPLETE_DELIVERY with a photo and the cash confirmed -> 200", forged.text.slice(0, 200));
  const replays = await Promise.all([1, 2, 3].map(() => api("POST", `/api/shipper/shipments/${van}/actions`, winner.token, { action: "COMPLETE_DELIVERY", codConfirmed: true }, { "Idempotency-Key": doneKey })));
  check(replays.every((r) => r.status === 200 || r.status === 409), "three parallel replays of the same key all answer cleanly", replays.map((r) => r.status).join(","));
  const dsr = shipRow(cash.id);
  check(dsr.collected && dsr.collectedAmount === rc.total, "the amount collected is the SERVER's COD figure, whatever the client sent", `${dsr.collectedAmount}`);
  check(orderRow(cash.id).status === "COMPLETED" && shipmentOf(cash.id).status === "DELIVERED", "order COMPLETED and shipment DELIVERED");
  eq(histCount(cash.id, "TrangThai='DELIVERED'"), 1, "one DELIVERED history row despite the replays");
  eq(noticeCount("BUYER", buyer.id, "DON_GIAO_THANH_CONG", cash.id), 1, "the buyer's 'delivered' notice is sent once");
  eq(noticeCount("SELLER", 1, "DON_DA_GIAO_CHO_KHACH", cash.id), 1, "the shop's notice is sent once");
  const lg = Object.fromEntries(sql(`SELECT LoaiBut, COUNT(*), SUM(SoTien) FROM SoCaiVi WHERE MaDonHang=${cash.id} GROUP BY LoaiBut`).map(([k, c, s]) => [k, [num(c), num(s)]]));
  check(lg.TAM_GIU_DOANH_THU?.[0] === 1 && lg.HOA_HONG?.[0] === 1, "settlement happened exactly once (one revenue row, one commission row)", JSON.stringify(lg));
  eq(lg.TAM_GIU_DOANH_THU?.[1], rc.goods - rc.discount, "revenue = goods - discount; the shipping fee is not seller revenue");
  check(shipRow(cash.id).attempts === 1 && num(one(`SELECT COUNT(*) FROM LanGiaoHang WHERE MaDonHang=${cash.id} AND KetQua='SUCCESS'`)) === 1, "the attempt is closed as SUCCESS");
  eq((await act(winner, van, "FAIL_DELIVERY", { failureReason: "OTHER" })).status, 409, "a finished parcel accepts nothing (FAIL)");
  eq((await act(winner, van, "START_DELIVERY")).status, 409, "a finished parcel accepts nothing (START)");
  eq((await upload(winner, van)).status, 409, "...nor more photos");
  const prepaid = await outForDelivery(buyer, S.ghn3, { method: "MOMO" });
  await upload(S.ghn3, prepaid.van);
  const pp = await act(S.ghn3, prepaid.van, "COMPLETE_DELIVERY", { codConfirmed: false });
  check(pp.status === 200 && !shipRow(prepaid.id).collected && shipRow(prepaid.id).cod === 0, "a prepaid (MoMo) parcel completes without any cash", pp.text.slice(0, 160));

  // ------------------------------------------------------------ failure, retry, reschedule
  section("10. Failure, reschedule and the three-attempt limit");
  const f = await outForDelivery(buyer, S.ghn1);
  eq((await act(S.ghn1, f.van, "FAIL_DELIVERY", {})).status, 400, "failing without a reason -> 400");
  eq((await act(S.ghn1, f.van, "FAIL_DELIVERY", { failureReason: "MADE_UP" })).status, 400, "failing with an unknown reason -> 400");
  const fail1 = await act(S.ghn1, f.van, "FAIL_DELIVERY", { failureReason: "CUSTOMER_NOT_HOME", note: "SECRET-NOTE-xyz gọi 3 lần không bắt máy" });
  check(fail1.status === 200 && shipmentOf(f.id).status === "DELIVERY_FAILED", "FAIL_DELIVERY -> DELIVERY_FAILED");
  is(orderRow(f.id).status, "SHIPPING", "the order stays SHIPPING while a retry is possible");
  const leak = await api("GET", `/api/shipping/orders/${f.id}/shipment`, buyer.token);
  check(!leak.text.includes("SECRET-NOTE") && leak.text.includes("Người nhận không có nhà"), "the buyer sees the reason label but never the shipper's private note");
  check(!(await api("GET", `/api/shipping/orders/${f.id}/shipment`, T.seller)).text.includes("SECRET-NOTE"), "...nor does the shop");
  check(noticeCount("BUYER", buyer.id, "DON_GIAO_THAT_BAI", f.id) === 1, "the buyer is told about the failure once");
  eq((await act(S.ghn1, f.van, "START_RETURN")).status, 409, "returning after 1 ordinary failure -> 409");
  eq((await act(S.ghn1, f.van, "RESCHEDULE", { rescheduleAt: new Date(Date.now() - 3600e3).toISOString() })).status, 400, "rescheduling in the past -> 400");
  eq((await act(S.ghn1, f.van, "RESCHEDULE", { rescheduleAt: new Date(Date.now() + 30 * 86400e3).toISOString() })).status, 400, "rescheduling 30 days ahead -> 400");
  eq((await act(S.ghn1, f.van, "RESCHEDULE", {})).status, 400, "rescheduling without a time -> 400");
  const slot = new Date(Date.now() + 5 * 3600e3);
  const rs = await act(S.ghn1, f.van, "RESCHEDULE", { rescheduleAt: slot.toISOString() });
  check(rs.status === 200 && shipmentOf(f.id).status === "RESCHEDULED", "RESCHEDULE -> RESCHEDULED");
  check(noticeCount("BUYER", buyer.id, "DON_GIAO_LAI", f.id) === 1 && noticeCount("SELLER", 1, "DON_GIAO_LAI", f.id) === 1, "buyer and shop are told the new date");
  const tooEarly = await act(S.ghn1, f.van, "START_DELIVERY");
  check(tooEarly.status === 409 && tooEarly.json?.code === "TOO_EARLY", "starting a rescheduled delivery more than 2h before the slot -> 409", tooEarly.text);
  sql(`UPDATE DonGiaoTanNoi SET ThoiGianHenGiaoLai=DATEADD(minute,30,SYSUTCDATETIME()) WHERE MaDonHang=${f.id}`);
  eq((await act(S.ghn1, f.van, "START_DELIVERY")).status, 200, "within 2h of the slot the delivery can start again");
  eq(shipRow(f.id).attempts, 2, "attempt counter is now 2");
  const atts = sql(`SELECT SoLan, KetQua, ISNULL(MaLyDo,'') FROM LanGiaoHang WHERE MaDonHang=${f.id} ORDER BY SoLan`);
  check(atts.length === 2 && atts[0][1] === "FAILED" && atts[0][2] === "CUSTOMER_NOT_HOME" && atts[1][1] === "IN_PROGRESS", "the attempt history keeps both attempts", JSON.stringify(atts));
  await upload(S.ghn1, f.van);
  const fin = await act(S.ghn1, f.van, "COMPLETE_DELIVERY", { codConfirmed: true });
  check(fin.status === 200 && orderRow(f.id).status === "COMPLETED", "the second attempt succeeds with its own photo");
  eq(num(one(`SELECT COUNT(DISTINCT MaLanGiao) FROM BangChungGiaoHang WHERE MaDonHang=${f.id}`)), 1, "the photo belongs to the second attempt only");

  // ------------------------------------------------------------ return
  section("11. Three failures -> return; nothing financial moves");
  const r = await outForDelivery(buyer, S.ghn1, { method: "MOMO" });
  const before = { lot: lotRow(), held: num(one(`SELECT SoDuTamGiu FROM ViCuaHang WHERE MaCuaHang=1`)), ledger: ledgerRows(r.id), refunds: num(one(`SELECT COUNT(*) FROM HoanTien h JOIN GiaoDichThanhToan g ON g.MaGiaoDich=h.MaGiaoDich WHERE g.MaNhomDonHang='${r.group}'`)), vouchers: num(one(`SELECT COUNT(*) FROM SuDungKhuyenMai WHERE MaDonHang=${r.id}`)) };
  for (let i = 1; i <= 3; i++) {
    if (i > 1) {
      sql(`UPDATE DonGiaoTanNoi SET ThoiGianHenGiaoLai=DATEADD(minute,30,SYSUTCDATETIME()) WHERE MaDonHang=${r.id}`);
      await step(S.ghn1, r.van, "START_DELIVERY");
    }
    eq((await act(S.ghn1, r.van, "FAIL_DELIVERY", { failureReason: i === 2 ? "WRONG_ADDRESS" : "CUSTOMER_UNREACHABLE" })).status, 200, `attempt ${i} fails`);
    if (i < 3) { eq((await act(S.ghn1, r.van, "START_RETURN")).status, 409, `return after ${i} failure(s) -> 409`); eq((await act(S.ghn1, r.van, "RESCHEDULE", { rescheduleAt: new Date(Date.now() + 3600e3).toISOString() })).status, 200, `reschedule after failure ${i}`); }
  }
  const noMore = await act(S.ghn1, r.van, "RESCHEDULE", { rescheduleAt: new Date(Date.now() + 3600e3).toISOString() });
  check(noMore.status === 409 && noMore.json?.code === "MAX_ATTEMPTS", "after the third failure rescheduling is refused (MAX_ATTEMPTS)", noMore.text);
  const sr = await act(S.ghn1, r.van, "START_RETURN");
  check(sr.status === 200 && shipmentOf(r.id).status === "RETURNING" && orderRow(r.id).status === "RETURN_PENDING", "START_RETURN -> RETURNING and the order is RETURN_PENDING");
  check(noticeCount("BUYER", buyer.id, "DON_DANG_HOAN", r.id) === 1 && noticeCount("SELLER", 1, "DON_DANG_HOAN", r.id) === 1, "buyer and shop are told once");
  eq((await act(S.ghn1, r.van, "START_DELIVERY")).status, 409, "a returning parcel cannot be delivered");
  eq((await act(S.ghn1, r.van, "COMPLETE_DELIVERY", { codConfirmed: true })).status, 409, "...nor completed");
  const arr = await act(S.ghn1, r.van, "ARRIVE_RETURN");
  check(arr.status === 200 && shipRow(r.id).arrived && shipmentOf(r.id).status === "RETURNING", "ARRIVE_RETURN stamps the arrival; still RETURNING until the shop confirms");
  const arr2 = await act(S.ghn1, r.van, "ARRIVE_RETURN");
  check(arr2.status === 200 && arr2.json.duplicate === true, "ARRIVE_RETURN twice is a harmless duplicate");
  eq(noticeCount("SELLER", 1, "HANG_HOAN_DEN_SHOP", r.id), 1, "the shop is told once that the parcel is back");
  const view = (await api("GET", `/api/shipping/orders/${r.id}/shipment`, T.seller)).json;
  check(view.needsReturnInspection === true, "the shop's view flags 'returned goods need inspection'");
  eq((await api("POST", `/api/shipping/orders/${r.id}/return/confirm`, buyer.token)).status, 403, "the buyer cannot confirm the return");
  eq((await api("POST", `/api/shipping/orders/${r.id}/return/confirm`, T.seller2)).status, 404, "another shop cannot confirm the return");
  eq((await api("POST", `/api/shipping/orders/${r.id}/return/confirm`, S.ghn1.token)).status, 403, "the shipper cannot confirm the return");
  const cf = await api("POST", `/api/shipping/orders/${r.id}/return/confirm`, T.seller, undefined, { "Idempotency-Key": randomUUID() });
  check(cf.status === 200 && shipmentOf(r.id).status === "RETURNED" && orderRow(r.id).status === "RETURNED", "the shop confirms: shipment RETURNED, order RETURNED", cf.text.slice(0, 160));
  eq((await api("POST", `/api/shipping/orders/${r.id}/return/confirm`, T.seller)).status, 409, "confirming again with a new key -> 409");
  check(noticeCount("BUYER", buyer.id, "DON_DA_HOAN_VE", r.id) === 1, "the buyer is told the return is confirmed");
  const afterRet = { lot: lotRow(), held: num(one(`SELECT SoDuTamGiu FROM ViCuaHang WHERE MaCuaHang=1`)), ledger: ledgerRows(r.id), refunds: num(one(`SELECT COUNT(*) FROM HoanTien h JOIN GiaoDichThanhToan g ON g.MaGiaoDich=h.MaGiaoDich WHERE g.MaNhomDonHang='${r.group}'`)), vouchers: num(one(`SELECT COUNT(*) FROM SuDungKhuyenMai WHERE MaDonHang=${r.id}`)) };
  eq(afterRet.ledger, before.ledger, "NO ledger row is written by a return (no automatic refund, payout or settlement)");
  eq(afterRet.refunds, before.refunds, "no refund record is created");
  eq(afterRet.held, before.held, "the shop's pending balance is untouched");
  eq(afterRet.lot.stock, before.lot.stock, "returned goods are NOT put back on sale automatically (stock unchanged)");
  eq(afterRet.lot.held, before.lot.held, "the stock reservation is untouched");
  eq(afterRet.vouchers, before.vouchers, "vouchers are untouched");
  check((await api("GET", `/api/shipping/orders/${r.id}/shipment`, T.seller)).json.returnRefundPending === true, "a prepaid returned order is flagged 'refund pending' for people to handle");
  eq(num(one(`SELECT COUNT(*) FROM LanGiaoHang WHERE MaDonHang=${r.id} AND KetQua='FAILED'`)), 3, "three failed attempts are on record");

  const rej = await outForDelivery(buyer, S.ghn2);
  await step(S.ghn2, rej.van, "FAIL_DELIVERY".replace("FAIL_DELIVERY", "START_TRANSIT")).catch(() => {});
  const rr = await act(S.ghn2, rej.van, "FAIL_DELIVERY", { failureReason: "CUSTOMER_REJECTED" });
  check(rr.status === 200, "customer refuses the parcel");
  const early2 = await act(S.ghn2, rej.van, "START_RETURN");
  check(early2.status === 200 && shipmentOf(rej.id).status === "RETURNING", "a refusal allows returning at once (attempt 1)");
  await step(S.ghn2, rej.van, "ARRIVE_RETURN");
  eq((await api("POST", `/api/shipping/orders/${rej.id}/return/confirm`, T.seller)).status, 200, "...and the shop confirms it");

  // ------------------------------------------------------------ cancel sync
  section("12. Cancelling the order closes the shipment");
  const c1 = await place(buyer, { method: "CASH" });
  await api("PATCH", `/api/orders/${c1.id}/status`, T.seller, { trangThai: "CONFIRMED" });
  const cx = await api("PATCH", `/api/orders/${c1.id}/status`, T.seller, { trangThai: "CANCELLED", lyDo: "e2e cancel" });
  check(cx.status < 300 && orderRow(c1.id).status === "CANCELLED" && shipmentOf(c1.id).status === "CANCELLED", "seller cancels: order CANCELLED and shipment CANCELLED together", cx.text.slice(0, 120));
  eq((await act(S.ghn1, c1.van, "ACCEPT", { codConfirmed: true })).status, 409, "a cancelled parcel refuses ACCEPT (409)");
  for (const a of ["PICKUP", "START_DELIVERY", "COMPLETE_DELIVERY"])
    check([403, 409].includes((await act(S.ghn1, c1.van, a, { codConfirmed: true })).status), `a cancelled parcel refuses ${a}`);
  const cev = await carrierEvent("GHN", { maVanDon: c1.van, action: "PICKUP", shipperId: S.ghn1.id });
  check([403, 409].includes(cev.status), "...and so does the carrier webhook");
  is(shipmentOf(c1.id).status, "CANCELLED", "the parcel is still CANCELLED after all that");
  eq(histCount(c1.id, "TrangThai='CANCELLED'"), 1, "one CANCELLED history row");
  const c2 = await place(buyer, { method: "CASH" });
  const bx = await api("PATCH", `/api/orders/${c2.id}/status`, buyer.token, { trangThai: "CANCELLED", lyDo: "đổi ý" });
  check(bx.status < 300 && shipmentOf(c2.id).status === "CANCELLED", "buyer cancels: shipment CANCELLED too", bx.text.slice(0, 120));
  const c3 = await place(buyer, { method: "CASH" });
  check((await api("PATCH", `/api/orders/${c3.id}/status`, T.seller, { trangThai: "CONFIRMED" })).status < 300, "setup");
  await api("PATCH", `/api/orders/${c3.id}/status`, T.seller, { trangThai: "PREPARING" });
  await api("PATCH", `/api/orders/${c3.id}/status`, T.seller, { trangThai: "CANCELLED", lyDo: "e2e cancel after preparing" });
  is(shipmentOf(c3.id).status, "CANCELLED", "cancelling while PREPARING also closes the shipment");
  eq(num(one(`SELECT COUNT(*) FROM HopThuDiVanChuyen WHERE MaDonHang IN (${c1.id},${c3.id})`)), 0, "a parcel the carrier never heard about queues nothing for the carrier");

  // ------------------------------------------------------------ assignment
  section("13. Dispatch, capacity");
  const d1 = await ready(buyer);
  const asg = await api("POST", `/api/dispatch/shipments/${d1.van}/assign`, S.dispatch.token, { shipperId: S.ghn2.id }, { "Idempotency-Key": randomUUID() });
  check(asg.status === 200 && shipmentOf(d1.id).shipper === S.ghn2.id, "a dispatcher assigns a parcel to a shipper of the same carrier", asg.text.slice(0, 160));
  const re = await api("POST", `/api/dispatch/shipments/${d1.van}/assign`, T.admin, { shipperId: S.ghn3.id }, { "Idempotency-Key": randomUUID() });
  check(re.status === 200 && shipmentOf(d1.id).shipper === S.ghn3.id, "an admin can reassign before pickup");
  eq((await api("POST", `/api/dispatch/shipments/${d1.van}/assign`, S.dispatch.token, { shipperId: S.ghtk1.id })).status, 409, "assigning to a shipper of another carrier -> 409");
  eq((await api("POST", `/api/dispatch/shipments/${d1.van}/assign`, S.dispatch.token, { shipperId: 99999 })).status, 404, "assigning to a missing shipper -> 404");
  eq((await act(S.ghn2, d1.van, "PICKUP")).status, 403, "the previous assignee can no longer act");
  const roster = await api("GET", "/api/dispatch/shippers", S.dispatch.token);
  check(roster.status === 200 && roster.json.length >= 4 && roster.json.every((x) => typeof x.dangPhuTrach === "number"), "the dispatcher sees the roster with live workloads");
  check(!/matKhau|hash/i.test(roster.text), "...without any password data");
  await step(S.ghn3, d1.van, "PICKUP"); await step(S.ghn3, d1.van, "START_TRANSIT", "START_DELIVERY");
  await upload(S.ghn3, d1.van); await act(S.ghn3, d1.van, "COMPLETE_DELIVERY", { codConfirmed: true });
  // capacity of 5 for ghn3
  cleanLeftovers();
  const parcels = [];
  for (let i = 0; i < 6; i++) parcels.push(await ready(await fresh("cap")));
  const outcomes = [];
  for (const p of parcels) outcomes.push((await act(S.ghn3, p.van, "ACCEPT")).status);
  eq(outcomes.filter((s) => s === 200).length, 5, "a shipper holds at most 5 active parcels (five accepted)");
  const capErr = await act(S.ghn3, parcels[5].van, "ACCEPT");
  check(capErr.status === 409 && capErr.json?.code === "CAPACITY_REACHED", "the sixth is refused with CAPACITY_REACHED", capErr.text);
  const me = await api("GET", "/api/shipper/me", S.ghn3.token);
  check(me.json.dangPhuTrach === 5 && me.json.toiDa === 5, "/shipper/me reports 5/5");
  const dis = await api("POST", `/api/dispatch/shipments/${parcels[5].van}/assign`, S.dispatch.token, { shipperId: S.ghn3.id });
  eq(dis.status, 409, "a dispatcher cannot push a sixth parcel on a full shipper either");
  const list = await api("GET", "/api/shipper/shipments?tab=pickup", S.ghn1.token);
  check(list.status === 200 && list.json.some((x) => x.maVanDon === parcels[5].van), "the open pool is visible to the carrier's shippers");
  check(!list.json.some((x) => x.maVanDon === parcels[0].van), "...but a parcel someone accepted leaves the pool");
  for (const t of ["pickup", "transit", "delivering", "redeliver", "return", "done"]) eq((await api("GET", `/api/shipper/shipments?tab=${t}`, S.ghn1.token)).status, 200, `tab '${t}' loads`);
  eq((await api("GET", "/api/shipper/shipments?tab=bogus", S.ghn1.token)).status, 400, "an unknown tab -> 400");
  eq((await api("GET", "/api/shipper/shipments?tab=pickup", S.ghtk1.token)).json.some((x) => x.maVanDon === parcels[5].van), false, "another carrier's shippers do not see this pool");
  cleanLeftovers();

  // ------------------------------------------------------------ webhook v2
  section("14. Carrier webhook v2");
  const w = await ready(buyer);
  const w2 = await ready(other);
  const ev = { maVanDon: w.van, action: "ASSIGN", shipperId: S.ghn1.id };
  const hdr = (body, o) => { const { eventId, ...h } = carrierHeaders("GHN", JSON.stringify(body), o); return h; };
  const post = (body, headers) => fetch("http://localhost:5099/api/shipping/carrier/events", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  eq((await post(ev, {})).status, 401, "no signature headers -> 401");
  eq((await post(ev, hdr(ev, { secret: "wrong-secret" }))).status, 401, "wrong secret -> 401");
  eq((await post(ev, hdr(ev, { ts: Math.floor(Date.now() / 1000) - 600 }))).status, 401, "a 10-minute-old timestamp -> 401 (stale)");
  eq((await post(ev, hdr(ev, { ts: Math.floor(Date.now() / 1000) + 600 }))).status, 401, "a timestamp 10 minutes in the future -> 401");
  const tampered = hdr(ev, {});
  eq((await post({ ...ev, action: "PICKUP" }, tampered)).status, 401, "a tampered body -> 401");
  eq((await post(ev, { ...hdr(ev, {}), "X-Carrier-Code": "NOPE" })).status, 401, "an unknown carrier code -> 401");
  eq((await carrierEvent("GHTK", ev)).status, 403, "GHTK signing for a GHN parcel -> 403 (wrong carrier)");
  const ok = await carrierEvent("GHN", ev);
  check(ok.status === 200 && shipmentOf(w.id).shipper === S.ghn1.id, "a correctly signed ASSIGN is accepted", ok.text.slice(0, 160));
  const dup = await carrierEvent("GHN", ev, { eventId: ok.eventId });
  check(dup.status === 200 && dup.json.duplicate === true, "replaying the same event id is a duplicate: nothing re-applied");
  eq(histCount(w.id, "TrangThai='ASSIGNED'"), 1, "...and exactly one history row exists");
  const evOther = { maVanDon: w2.van, action: "ASSIGN", shipperId: S.ghn1.id };
  const reuse = await carrierEvent("GHN", evOther, { eventId: ok.eventId });
  eq(reuse.status, 409, "the same event id used on a DIFFERENT parcel -> 409");
  is(shipmentOf(w2.id).status, "READY_FOR_PICKUP", "...and that parcel did not move");
  eq((await carrierEvent("GHN", { maVanDon: w.van, action: "COMPLETE_DELIVERY", shipperId: S.ghn1.id, proofBypass: true })).status, 409, "ASSIGNED -> DELIVERED over the webhook -> 409 (out of order)");
  eq((await carrierEvent("GHN", { maVanDon: w.van, action: "PICKUP", shipperId: S.ghn2.id })).status, 403, "naming a shipper that is not the assigned one -> 403");
  eq((await carrierEvent("GHN", { maVanDon: w.van, action: "PICKUP" })).status, 403, "not naming any shipper -> 403");
  eq((await carrierEvent("GHN", { maVanDon: w.van, action: "ACCEPT", shipperId: S.ghn1.id })).status, 403, "a carrier system cannot ACCEPT on someone's behalf");
  eq((await carrierEvent("GHN", { maVanDon: w.van, action: "COMPLETE_RETURN", shipperId: S.ghn1.id })).status, 403, "a carrier system cannot confirm a return");
  eq((await carrierEvent("GHN", { maVanDon: w.van, action: "CANCEL", shipperId: S.ghn1.id })).status, 400, "a carrier system cannot send CANCEL");
  eq((await carrierEvent("GHN", { maVanDon: "NOPE", action: "PICKUP", shipperId: 1 })).status, 404, "unknown parcel -> 404");
  const garbage = await fetch("http://localhost:5099/api/shipping/carrier/events", { method: "POST", headers: { "Content-Type": "application/json", ...(() => { const { eventId, ...h } = carrierHeaders("GHN", "not json"); return h; })() }, body: "not json" });
  eq(garbage.status, 400, "a signed but malformed body -> 400");
  for (const a of ["PICKUP", "START_TRANSIT", "START_DELIVERY"]) eq((await carrierEvent("GHN", { maVanDon: w.van, action: a, shipperId: S.ghn1.id })).status, 200, `signed ${a} accepted`);
  const noProof = await carrierEvent("GHN", { maVanDon: w.van, action: "COMPLETE_DELIVERY", shipperId: S.ghn1.id, codConfirmed: true });
  check(noProof.status === 409 && noProof.json?.code === "PROOF_REQUIRED", "COMPLETE_DELIVERY from a real carrier without a photo -> PROOF_REQUIRED", noProof.text);
  const byp = await carrierEvent("GHN", { maVanDon: w.van, action: "COMPLETE_DELIVERY", shipperId: S.ghn1.id, codConfirmed: true, proofBypass: true });
  check(byp.status === 200 && orderRow(w.id).status === "COMPLETED", "the SIMULATOR (Development + AllowProofBypass) may skip the photo", byp.text.slice(0, 160));
  eq(histCount(w.id, "LoaiNguoiThucHien='SIMULATOR'"), 5, "...and every step is recorded with actor SIMULATOR");
  const gt = await carrierGet("GHN", "shipments");
  check(gt.status === 200 && Array.isArray(gt.json) && gt.json.some((x) => x.maVanDon === w2.van), "the signed poll lists the carrier's open parcels");
  eq((await carrierGet("GHN", "shipments", { secret: "bad" })).status, 401, "the signed poll rejects a bad signature");
  check((await carrierGet("GHTK", "shipments")).json.every((x) => x.maVanDon !== w2.van), "...and never shows another carrier's parcels");
  eq((await fetch("http://localhost:5099/api/shipping/carrier/shippers")).status, 401, "unsigned poll -> 401");
  check(cfg.ShippingSimulation.AllowProofBypass === false, "AllowProofBypass is false in the checked-in configuration");

  // ------------------------------------------------------------ webhook v1
  section("15. Webhook v1 serves only legacy shipments, and is now validated");
  const v2hook = await api("POST", "/api/shipping/webhook", null, { secret: shippingWebhookSecret, maVanDon: w2.van, trangThai: "DELIVERED" });
  eq(v2hook.status, 409, "a v2 shipment refuses the old webhook (WORKFLOW_V2)");
  is(shipmentOf(w2.id).status, "READY_FOR_PICKUP", "...and does not move");
  const lg1 = await place(buyer, { method: "CASH" });
  sql(`UPDATE DonGiaoTanNoi SET PhienBanQuyTrinh=1, TrangThaiVanChuyen='ASSIGNED' WHERE MaDonHang=${lg1.id}`);
  for (const to of ["CONFIRMED", "PREPARING", "READY_FOR_DELIVERY", "SHIPPING"]) await api("PATCH", `/api/orders/${lg1.id}/status`, T.seller, { trangThai: to });
  is(orderRow(lg1.id).status, "SHIPPING", "setup: a legacy (v1) order is SHIPPING; the seller path still works for it");
  const hook = (st, secret = shippingWebhookSecret) => api("POST", "/api/shipping/webhook", null, { secret, maVanDon: lg1.van, trangThai: st });
  eq((await hook("DELIVERED", "wrong")).status, 401, "v1: wrong secret -> 401");
  eq((await hook("DELIVERED")).status, 409, "v1: ASSIGNED -> DELIVERED is refused (no skipping steps)");
  eq((await hook("PICKED_UP")).status, 204, "v1: PICKED_UP accepted");
  eq((await hook("PICKED_UP")).status, 204, "v1: the same message again is accepted as a no-op");
  eq(histCount(lg1.id, "TrangThai='PICKED_UP'"), 1, "v1: no duplicate history");
  eq((await hook("IN_TRANSIT")).status, 204, "v1: IN_TRANSIT accepted");
  eq((await hook("PICKED_UP")).status, 409, "v1: a stale PICKED_UP after IN_TRANSIT is refused");
  eq((await hook("FAILED")).status, 204, "v1: FAILED is now accepted (it used to be a 409 from a CHECK violation)");
  is(shipmentOf(lg1.id).status, "DELIVERY_FAILED", "v1: FAILED is stored as DELIVERY_FAILED");
  eq((await hook("DELIVERED")).status, 204, "v1: a later DELIVERED after a failure is accepted");
  const dd = await Promise.all([hook("DELIVERED"), hook("DELIVERED"), hook("DELIVERED")]);
  check(dd.every((x) => x.status === 204), "v1: repeated DELIVERED are harmless");
  eq(histCount(lg1.id, "TrangThai='DELIVERED'"), 1, "v1: one DELIVERED row");
  eq(noticeCount("BUYER", buyer.id, "DON_GIAO_THANH_CONG", lg1.id), 1, "v1: one 'delivered' notice (it used to repeat)");
  is(orderRow(lg1.id).status, "COMPLETED", "v1: the order completes once");
  eq(num(one(`SELECT COUNT(*) FROM SoCaiVi WHERE MaDonHang=${lg1.id} AND LoaiBut='TAM_GIU_DOANH_THU'`)), 1, "v1: settlement once");
  eq((await hook("IN_TRANSIT")).status, 409, "v1: DELIVERED -> IN_TRANSIT (backwards) is refused");

  // ------------------------------------------------------------ outbox
  section("16. The carrier being down never breaks the order (outbox)");
  const simUp = async () => { try { return (await fetch(`${SIM}/health`)).ok; } catch { return false; } };
  if (!(await simUp())) console.log("   (simulator is not running: outbox delivery cases skipped)");
  else {
    const registered = async (van) => { const j = await (await fetch(`${SIM}/simulator`)).json(); return j.recent.some((l) => l.includes(`registered ${van}`)); };
    const before = await place(buyer);
    await sellerReady(T.seller, before.id);
    let seen = false;
    for (let i = 0; i < 12 && !seen; i++) { await sleep(1000); seen = await registered(before.van); }
    check(seen, "with the carrier up, the parcel is registered with it shortly after the shop marks it ready");
    check(num(one(`SELECT COUNT(*) FROM HopThuDiVanChuyen WHERE MaDonHang=${before.id} AND TrangThai='SENT'`)) === 1, "...and the outbox row is SENT");
    // the carrier is down: the order still commits, the registration waits in the outbox and is delivered once it is back
    killPort(5100);
    await sleep(1500);
    check(!(await simUp()), "setup: the carrier simulator is stopped");
    const down = await place(buyer);
    const rd = await api("PATCH", `/api/orders/${down.id}/status`, T.seller, { trangThai: "CONFIRMED" });
    await api("PATCH", `/api/orders/${down.id}/status`, T.seller, { trangThai: "PREPARING" });
    const rdy2 = await api("PATCH", `/api/orders/${down.id}/status`, T.seller, { trangThai: "READY_FOR_DELIVERY" });
    check(rd.status < 300 && rdy2.status < 300 && orderRow(down.id).status === "READY_FOR_DELIVERY", "the shop marks the order ready while the carrier is DOWN, and that succeeds");
    await sleep(7000);
    const row = sql(`SELECT TrangThai, SoLanThu, ISNULL(LoiCuoi,'') FROM HopThuDiVanChuyen WHERE MaDonHang=${down.id}`)[0];
    check(row && row[0] === "PENDING" && num(row[1]) >= 1 && row[2].length > 0, "the registration stays PENDING with an error recorded and a retry counted", JSON.stringify(row));
    check(shipmentOf(down.id).status === "READY_FOR_PICKUP", "the shipment is READY_FOR_PICKUP regardless (no orphan, no rollback)");
    check((await act(S.ghn1, down.van, "ACCEPT")).status === 200, "shippers can already work the parcel (the portal talks to the API, not to the carrier)");
    sql(`UPDATE HopThuDiVanChuyen SET LanThuTiepTheo=SYSUTCDATETIME() WHERE MaDonHang=${down.id}`);
    startSim();
    let sent = false;
    for (let i = 0; i < 30 && !sent; i++) { await sleep(1000); sent = one(`SELECT TrangThai FROM HopThuDiVanChuyen WHERE MaDonHang=${down.id}`) === "SENT"; }
    check(sent, "when the carrier comes back the queued registration is delivered");
    check(await registered(down.van), "...and the carrier knows the parcel");
    sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='CANCELLED' WHERE MaDonHang=${down.id}`);
  }

  // ------------------------------------------------------------ admin shipper APIs and privacy
  section("17. Admin shipper APIs, dispatch board and phone privacy");
  for (const [who, tok] of [["a buyer", buyer.token], ["a seller", T.seller], ["a shipper", S.ghn1.token], ["a dispatcher", S.dispatch.token]]) {
    eq((await api("GET", "/api/admin/shippers", tok)).status, 403, `${who} cannot list shippers through the admin API`);
    eq((await api("GET", `/api/admin/shippers/${S.ghn1.id}`, tok)).status, 403, `${who} cannot open shipper details`);
    eq((await api("PUT", `/api/admin/shippers/${S.ghn1.id}/status`, tok, { trangThai: "DISABLED" })).status, 403, `${who} cannot lock a shipper`);
  }
  eq((await api("GET", "/api/admin/shippers")).status, 401, "anonymous -> 401");
  const roster2 = await api("GET", "/api/admin/shippers", T.admin);
  check(roster2.status === 200 && roster2.json.length >= 5 && roster2.json.every((x) => "tenDVVC" in x && x.toiDa === 5 && typeof x.dangPhuTrach === "number" && "createdAt" in x), "the admin roster has carrier name, workload, capacity and creation time");
  check(!/matKhau|hash/i.test(roster2.text), "...and no password data");
  const det = await api("GET", `/api/admin/shippers/${S.ghn1.id}`, T.admin);
  check(det.status === 200 && Array.isArray(det.json.parcels) && typeof det.json.daGiao === "number", "shipper detail lists the parcels they carry");
  eq((await api("GET", "/api/admin/shippers/999999", T.admin)).status, 404, "unknown shipper -> 404");
  eq((await api("POST", "/api/admin/shippers", T.admin, { maDVVC: 1, hoTen: "Trùng", sdt: "0900000000", taiKhoan: "e2e_ghn1", matKhau: "Shipper@123" })).status, 409, "a duplicate account name -> 409");
  eq((await api("POST", "/api/admin/shippers", T.admin, { maDVVC: 1, hoTen: "Ngắn", sdt: "0900000001", taiKhoan: "e2e_short", matKhau: "123" })).status, 400, "a short password -> 400");
  const lockT = await api("PUT", `/api/admin/shippers/${S.ghn3.id}/status`, T.admin, { trangThai: "DISABLED" });
  check(lockT.status === 200 && (await api("GET", "/api/shipper/me", S.ghn3.token)).status === 401, "a locked shipper's existing token stops working");
  check(!(await login("shipper", "e2e_ghn3", SHIPPER_PASSWORD)), "...and they cannot sign in again");
  eq((await api("PUT", `/api/admin/shippers/${S.ghn3.id}/status`, T.admin, { trangThai: "ACTIVE" })).status, 200, "an admin unlocks the account");
  S.ghn3.token = await login("shipper", "e2e_ghn3", SHIPPER_PASSWORD);
  eq((await api("PUT", `/api/admin/shippers/${S.ghn3.id}/status`, T.admin, { trangThai: "WHATEVER" })).status, 400, "an invalid status -> 400");
  const q = await api("GET", "/api/dispatch/queue", T.admin);
  check(q.status === 200 && Array.isArray(q.json) && q.json.every((x) => ["READY_FOR_PICKUP", "ASSIGNED"].includes(x.trangThai)), "the dispatch board lists only parcels that still need or may change a shipper");
  eq((await api("GET", "/api/dispatch/queue", S.ghn1.token)).status, 403, "a plain shipper cannot read the dispatch board");
  const dq = await api("GET", "/api/dispatch/queue", S.dispatch.token);
  check(dq.status === 200 && dq.json.every((x) => x.maDVVC === 1), "a dispatcher reads the board, own carrier only");
  const pv = await outForDelivery(buyer, S.ghn1);
  const asBuyer = (await api("GET", `/api/shipping/orders/${pv.id}/shipment`, buyer.token)).json.shipper;
  const asSeller = (await api("GET", `/api/shipping/orders/${pv.id}/shipment`, T.seller)).json.shipper;
  check(/^0901\*+\d{3}$/.test(asBuyer.sdt) && asSeller.sdt === "0901000001", "the buyer gets a masked shipper phone; the shop gets the real one", `${asBuyer.sdt} / ${asSeller.sdt}`);
  sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='CANCELLED' WHERE MaDonHang=${pv.id}`);

  // ------------------------------------------------------------ the seller cannot reassign a carrier
  section("18. A seller picks a carrier at most once, and only when none was found");
  const chooseCarrier = (orderId, body, tok = T.seller) => api("POST", "/api/shipping/shipments", tok, { maDonHang: orderId, trongLuongGram: 777, ...body });
  const snap = (id) => ({ order: orderRow(id), ship: shipRow(id), group: num(one(`SELECT TongThanhToan FROM NhomDonHang WHERE MaNhomDonHang=(SELECT MaNhomDonHang FROM DonHang WHERE MaDonHang=${id})`)),
    pay: num(one(`SELECT SoTien FROM GiaoDichThanhToan WHERE MaNhomDonHang=(SELECT MaNhomDonHang FROM DonHang WHERE MaDonHang=${id})`)),
    weight: num(one(`SELECT TrongLuongGram FROM DonGiaoTanNoi WHERE MaDonHang=${id}`)), carrier: one(`SELECT ISNULL(CAST(MaDVVC AS VARCHAR(10)),'none') FROM DonGiaoTanNoi WHERE MaDonHang=${id}`),
    van: one(`SELECT MaVanDon FROM DonGiaoTanNoi WHERE MaDonHang=${id}`), history: histCount(id) });
  for (const method of ["CASH", "MOMO"]) {
    const f = await place(buyer, { method });
    sql(`UPDATE DonGiaoTanNoi SET MaDVVC=NULL WHERE MaDonHang=${f.id}`);       // the system found no carrier at checkout
    const b4 = snap(f.id);
    const first = await chooseCarrier(f.id, { maDVVC: 2 });
    check(first.status === 200, `[${method}] case 1: no carrier yet -> the seller picks one`, first.text.slice(0, 120));
    const a1 = snap(f.id);
    is(a1.carrier, "2", `[${method}] the carrier is now GHTK`);
    const other = await chooseCarrier(f.id, { maDVVC: 1 });
    check(other.status === 409 && other.json?.code === "CARRIER_ALREADY_ASSIGNED", `[${method}] case 2: asking for another carrier -> 409 CARRIER_ALREADY_ASSIGNED`, other.text);
    check(!/connection|stack|sql/i.test(other.text), `[${method}] ...without leaking internals`);
    is(snap(f.id).carrier, "2", `[${method}] ...and the carrier is still GHTK`);
    const again = await chooseCarrier(f.id, { maDVVC: 2 });
    check(again.status === 200, `[${method}] case 3: asking for the same carrier again -> 200 (idempotent)`);
    const a3 = snap(f.id);
    check(JSON.stringify(a3) === JSON.stringify(a1), `[${method}] ...with no duplicate side effects (history, tracking code, fee, totals unchanged)`);
    const noCarrierKey = await chooseCarrier(f.id, {});
    check(noCarrierKey.status === 200 && snap(f.id).carrier === "2", `[${method}] a request that names no carrier cannot clear or change it`);
    // cases 6-9: the money and the weight are exactly what checkout fixed
    eq(a3.order.fee, b4.order.fee, `[${method}] case 6: PhiVanChuyen unchanged`);
    eq(a3.ship.cod, b4.ship.cod, `[${method}] case 7: COD unchanged`);
    check(a3.pay === b4.pay && a3.group === b4.group && a3.order.total === b4.order.total, `[${method}] case 8: payment amount, group total and order total unchanged (${b4.pay})`);
    eq(a3.weight, b4.weight, `[${method}] case 9: weight (request said 777) stays the checkout snapshot`);
    // the rule does not stop the normal flow: ready -> dispatcher assigns a shipper
    await sellerReady(T.seller, f.id);
    const asg = await api("POST", `/api/dispatch/shipments/${f.van}/assign`, S.dispatch.token, { shipperId: S.ghn1.id });
    check(first.status === 200 && shipmentOf(f.id).status === "READY_FOR_PICKUP", `[${method}] the order still becomes READY_FOR_PICKUP afterwards`);
    eq(asg.status, 403, `[${method}] a carrier-1 dispatcher still cannot assign a carrier-2 parcel (403): the workflow rules are unchanged`);
  }
  // case 4: two different carriers requested at the same moment on a parcel that has none -> exactly one wins
  let split = { ok: 0, conflict: 0, bad: 0 }, winners = new Set();
  for (let round = 0; round < 6; round++) {
    const c4 = await place(buyer, { method: "CASH" });
    sql(`UPDATE DonGiaoTanNoi SET MaDVVC=NULL WHERE MaDonHang=${c4.id}`);
    const [r1, r2] = await Promise.all([chooseCarrier(c4.id, { maDVVC: 1 }), chooseCarrier(c4.id, { maDVVC: 2 })]);
    const oks = [r1, r2].filter((x) => x.status === 200).length, conflicts = [r1, r2].filter((x) => x.status === 409).length;
    split = { ok: split.ok + oks, conflict: split.conflict + conflicts, bad: split.bad + (oks + conflicts === 2 ? 0 : 1) };
    const final = snap(c4.id).carrier;
    winners.add(final);
    check(oks === 1 && conflicts === 1 && ((final === "1" && r1.status === 200) || (final === "2" && r2.status === 200)), `case 4 (round ${round + 1}): exactly one request wins and the stored carrier is the winner's (${r1.status}/${r2.status}, carrier ${final})`);
  }
  check(split.bad === 0, "case 4: never two winners, never last-write-wins");
  // another seller cannot touch it at all
  const foreign = await place(buyer, { method: "CASH" });
  sql(`UPDATE DonGiaoTanNoi SET MaDVVC=NULL WHERE MaDonHang=${foreign.id}`);
  eq((await chooseCarrier(foreign.id, { maDVVC: 1 }, T.seller2)).status, 404, "another shop cannot choose the carrier of this order (404)");
  eq((await chooseCarrier(foreign.id, { maDVVC: 1 }, buyer.token)).status, 403, "a buyer cannot either (403)");
  is(snap(foreign.id).carrier, "none", "...the carrier stays empty");
  eq((await chooseCarrier(foreign.id, { maDVVC: 99999 })).status, 400, "an unknown carrier is refused (400)");
  // the carrier stays unchangeable once the parcel has moved on
  const moved = await ready(buyer);
  eq((await chooseCarrier(moved.id, { maDVVC: moved.carrier === 1 ? 2 : 1 })).status, 409, "after READY_FOR_PICKUP the seller cannot change the carrier either (409)");
  // case 5: admin/dispatcher flows keep working (assignment of shippers, reassign before pickup)
  const dsp = await ready(buyer);
  const as1 = await api("POST", `/api/dispatch/shipments/${dsp.van}/assign`, S.dispatch.token, { shipperId: S.ghn1.id });
  const as2 = await api("POST", `/api/dispatch/shipments/${dsp.van}/assign`, T.admin, { shipperId: S.ghn2.id });
  check(as1.status === 200 && as2.status === 200 && shipmentOf(dsp.id).shipper === S.ghn2.id, "case 5: dispatcher assigns and admin reassigns a shipper as before");
  // case 10: legacy v1 shipments keep their behaviour
  const v1 = await place(buyer, { method: "CASH" });
  // rebuild what a legacy order looked like before a carrier was assigned: no shipping fee yet, no tracking code
  const feeNow = shipRow(v1.id).fee;
  sql(`UPDATE DonHang SET PhiVanChuyen=0, TongTien=TongTien-${feeNow} WHERE MaDonHang=${v1.id}`);
  sql(`UPDATE NhomDonHang SET TongPhiVanChuyen=TongPhiVanChuyen-${feeNow}, TongThanhToan=TongThanhToan-${feeNow} WHERE MaNhomDonHang=(SELECT MaNhomDonHang FROM DonHang WHERE MaDonHang=${v1.id})`);
  sql(`UPDATE GiaoDichThanhToan SET SoTien=SoTien-${feeNow} WHERE MaNhomDonHang=(SELECT MaNhomDonHang FROM DonHang WHERE MaDonHang=${v1.id})`);
  sql(`UPDATE DonGiaoTanNoi SET PhienBanQuyTrinh=1, MaDVVC=NULL, MaVanDon=NULL, PhiVanChuyen=0, SoTienCOD=SoTienCOD-${feeNow} WHERE MaDonHang=${v1.id}`);
  const v1r = await chooseCarrier(v1.id, { maDVVC: 2, trongLuongGram: 1200 });
  const v1s = shipmentOf(v1.id);
  check(v1r.status === 200 && v1s.status === "ASSIGNED" && v1s.carrier === 2 && v1s.version === 1, "case 10: a legacy v1 shipment is still created and assigned through this endpoint", `${v1r.status} ${JSON.stringify(v1s)}`);
  sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='CANCELLED' WHERE MaDonHang=${v1.id}`);

  // ------------------------------------------------------------ outbox, capacity race and idempotency under concurrency
  section("19. Outbox events, the 5-parcel capacity race, and exactly-once under concurrency");
  const outboxCount = (id, kind) => num(one(`SELECT COUNT(*) FROM HopThuDiVanChuyen WHERE MaDonHang=${id} AND Loai='${kind}'`));
  // -- outbox: MARK_READY queues exactly one registration, replays and races queue no second one
  const ob1 = await place(buyer);
  await api("PATCH", `/api/orders/${ob1.id}/status`, T.seller, { trangThai: "CONFIRMED" });
  await api("PATCH", `/api/orders/${ob1.id}/status`, T.seller, { trangThai: "PREPARING" });
  const [m1, m2] = await Promise.all([1, 2].map(() => api("PATCH", `/api/orders/${ob1.id}/status`, T.seller, { trangThai: "READY_FOR_DELIVERY" })));
  check([m1, m2].filter((x) => x.status === 200).length === 1 && [m1, m2].every((x) => x.status !== 500), `outbox: two simultaneous MARK_READY -> exactly one wins (${m1.status}/${m2.status}), neither is a 500`);
  eq(outboxCount(ob1.id, "CARRIER_REGISTER"), 1, "outbox: exactly one CARRIER_REGISTER for that parcel");
  is(shipmentOf(ob1.id).status, "READY_FOR_PICKUP", "outbox: the parcel is READY_FOR_PICKUP");
  // the same logical event queued again (state wound back by hand) is an idempotent success: no 500, still one row
  sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='WAITING_ASSIGNMENT' WHERE MaDonHang=${ob1.id}`);
  sql(`UPDATE DonHang SET TrangThaiDonHang='PREPARING' WHERE MaDonHang=${ob1.id}`);
  const again = await api("PATCH", `/api/orders/${ob1.id}/status`, T.seller, { trangThai: "READY_FOR_DELIVERY" });
  check(again.status === 200, `outbox: re-queuing the same event is a success, not an error (${again.status})`, again.text.slice(0, 150));
  is(shipmentOf(ob1.id).status, "READY_FOR_PICKUP", "outbox: a replayed MARK_READY still reaches READY_FOR_PICKUP");
  eq(outboxCount(ob1.id, "CARRIER_REGISTER"), 1, "outbox: ...and there is still exactly one row (the unique index is the guard)");
  // cancel after the carrier already knows the parcel queues exactly one CARRIER_CANCEL, even if cancel is raced
  sql(`UPDATE HopThuDiVanChuyen SET TrangThai='SENT', SentAt=SYSUTCDATETIME() WHERE MaDonHang=${ob1.id} AND Loai='CARRIER_REGISTER'`);
  sql(`UPDATE DonHang SET TrangThaiDonHang='PREPARING' WHERE MaDonHang=${ob1.id}`);
  const [x1, x2] = await Promise.all([1, 2].map(() => api("PATCH", `/api/orders/${ob1.id}/status`, T.seller, { trangThai: "CANCELLED", lyDo: "e2e" })));
  check([x1, x2].filter((x) => x.status === 200).length === 1 && [x1, x2].every((x) => x.status !== 500), `outbox: two simultaneous cancels -> one wins, no 500 (${x1.status}/${x2.status})`);
  eq(outboxCount(ob1.id, "CARRIER_CANCEL"), 1, "outbox: exactly one CARRIER_CANCEL");
  is(shipmentOf(ob1.id).status, "CANCELLED", "outbox: the shipment is CANCELLED");
  // -- capacity: a shipper at 4/5 and two parcels fought over at the same instant -> never 6/5
  cleanLeftovers();
  const active = (shipper) => num(one(`SELECT COUNT(*) FROM DonGiaoTanNoi WHERE MaShipper=${shipper.id} AND TrangThaiVanChuyen IN ('ASSIGNED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERY_FAILED','RESCHEDULED','RETURNING')`));
  const ROUNDS_CAP = 5;
  for (let round = 1; round <= ROUNDS_CAP; round++) {
    cleanLeftovers();
    for (let i = 0; i < 4; i++) { const p = await ready(await fresh("c4")); await step(S.ghn3, p.van, "ACCEPT"); }
    eq(active(S.ghn3), 4, `capacity round ${round}: the shipper starts at 4/5`);
    const [pa, pb] = [await ready(await fresh("ca")), await ready(await fresh("cb"))];
    const viaAccept = round % 2 === 1;
    const res = await Promise.all(viaAccept
      ? [act(S.ghn3, pa.van, "ACCEPT"), act(S.ghn3, pb.van, "ACCEPT")]
      : [api("POST", `/api/dispatch/shipments/${pa.van}/assign`, S.dispatch.token, { shipperId: S.ghn3.id }, { "Idempotency-Key": randomUUID() }), api("POST", `/api/dispatch/shipments/${pb.van}/assign`, S.dispatch.token, { shipperId: S.ghn3.id }, { "Idempotency-Key": randomUUID() })]);
    const won = res.filter((r) => r.status === 200).length, full = res.filter((r) => r.status === 409 && r.json?.code === "CAPACITY_REACHED").length;
    check(won === 1 && full === 1, `capacity round ${round} (${viaAccept ? "ACCEPT" : "dispatcher ASSIGN"}): exactly one wins, the other is refused with CAPACITY_REACHED (${res.map((r) => r.status + (r.json?.code ? ":" + r.json.code : "")).join(" / ")})`);
    eq(active(S.ghn3), 5, `capacity round ${round}: the shipper ends at exactly 5/5, never 6/5`);
  }
  // 5/5 refuses, and each way of leaving the road frees a place
  const full5 = await ready(await fresh("c5"));
  eq((await act(S.ghn3, full5.van, "ACCEPT")).status, 409, "capacity: at 5/5 a further ACCEPT is refused");
  const mine = sql(`SELECT TOP 3 MaDonHang FROM DonGiaoTanNoi WHERE MaShipper=${S.ghn3.id} AND TrangThaiVanChuyen='ASSIGNED' ORDER BY MaDonHang`).map((r) => num(r[0]));
  for (const [i, status] of ["DELIVERED", "RETURNED", "CANCELLED"].entries()) {
    sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='${status}' WHERE MaDonHang=${mine[i]}`);
    eq(active(S.ghn3), 4 - i, `capacity: a ${status} parcel no longer counts (${5 - i} -> ${4 - i})`);
  }
  eq((await act(S.ghn3, full5.van, "ACCEPT")).status, 200, "capacity: once a place is free the next parcel can be accepted");
  // two DIFFERENT shippers accepting two different parcels at once are both served (no needless serialisation)
  cleanLeftovers();
  const [pd1, pd2] = [await ready(await fresh("d1")), await ready(await fresh("d2"))];
  const dres = await Promise.all([act(S.ghn1, pd1.van, "ACCEPT"), act(S.ghn2, pd2.van, "ACCEPT")]);
  check(dres.every((r) => r.status === 200) && shipmentOf(pd1.id).shipper === S.ghn1.id && shipmentOf(pd2.id).shipper === S.ghn2.id, `capacity: two shippers on two parcels at once both succeed (${dres.map((r) => r.status).join("/")})`);
  // -- exactly-once: eight simultaneous copies of one request
  const solo = await ready(await fresh("e1"));
  await step(S.ghn1, solo.van, "ACCEPT");
  const soloKey = randomUUID();
  const copies = await Promise.all(Array.from({ length: 8 }, () => api("POST", `/api/shipper/shipments/${solo.van}/actions`, S.ghn1.token, { action: "PICKUP" }, { "Idempotency-Key": soloKey })));
  check(copies.every((r) => r.status === 200 || r.status === 409) && copies.some((r) => r.status === 200), `idempotency: 8 simultaneous copies of one PICKUP all answer cleanly (${copies.map((r) => r.status).join(",")})`);
  eq(histCount(solo.id, "TrangThai='PICKED_UP'"), 1, "idempotency: ...and exactly one PICKED_UP history row");
  eq(noticeCount("BUYER", num(one(`SELECT MaNguoiMua FROM DonHang WHERE MaDonHang=${solo.id}`)), "DON_DANG_GIAO", solo.id), 1, "idempotency: ...and exactly one notification");
  is(orderRow(solo.id).status, "SHIPPING", "idempotency: the order moved once");
  cleanLeftovers();

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
