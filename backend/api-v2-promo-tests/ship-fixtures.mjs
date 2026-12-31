// Builds one delivery order per shipment state for the UI checks, all for one demo buyer, and prints their ids as JSON.
//   node ship-fixtures.mjs  ->  { "OUT_FOR_DELIVERY": 1270, "DELIVERY_FAILED": 1271, ... }
import { randomUUID } from "node:crypto";
import { api, sql, one, num, login, ensureShippers, sellerReady, shipmentOf, JPEG, proofForm, PASSWORD } from "./ship-lib.mjs";

const runId = Date.now().toString(36).toUpperCase().slice(-6);
const S = await ensureShippers();
// start from a clean workload: close the open test parcels of the e2e shippers
sql(`UPDATE LanGiaoHang SET KetQua='FAILED', MaLyDo='OTHER', KetThucLuc=SYSUTCDATETIME() WHERE KetQua='IN_PROGRESS' AND MaShipper IN (SELECT MaShipper FROM NguoiGiaoHang WHERE TaiKhoan LIKE 'e2e[_]%')`);
sql(`UPDATE DonGiaoTanNoi SET TrangThaiVanChuyen='CANCELLED' WHERE MaShipper IN (SELECT MaShipper FROM NguoiGiaoHang WHERE TaiKhoan LIKE 'e2e[_]%') AND TrangThaiVanChuyen NOT IN ('DELIVERED','RETURNED','CANCELLED')`);
const seller = await login("seller", "seller1");
const buyerName = process.env.FIXTURE_BUYER ?? "uishipbuyer";
let b = await api("POST", `/api/auth/login?role=buyer`, null, { username: buyerName, password: PASSWORD });
if (!b.json?.accessToken) {
  await api("POST", "/api/auth/register/buyer", null, { username: buyerName, password: PASSWORD, fullName: "Nguyễn Thị Lan", email: `${buyerName}@test.com`, phoneNumber: "0987654321" });
  b = await api("POST", `/api/auth/login?role=buyer`, null, { username: buyerName, password: PASSWORD });
}
const token = b.json.accessToken;
let address = (await api("GET", "/api/addresses", token)).json?.find?.((a) => a.tenNguoiNhan === "Nguyễn Thị Lan");
if (!address) address = (await api("POST", "/api/addresses", token, { diaChi: "45 Lê Lợi, Quận 1, TP.HCM", tenNguoiNhan: "Nguyễn Thị Lan", sdt: "0987654321", macDinh: true })).json;
const src = num(one(`SELECT TOP 1 l.MaLo FROM LoSanPham l JOIN SanPham p ON p.MaSanPham=l.MaSanPham WHERE p.MaCuaHang=1 AND p.GiaGoc>=150000 AND l.TrangThai='ACTIVE' ORDER BY l.MaLo`));
const lot = num(one(`INSERT INTO LoSanPham (MaSanPham, MaLoCuaNguoiBan, DonViTinh, NgayNhap, HanSuDung, SoLuongNhap, SoLuongTon, SoLuongDaGiu, PhanTramGiamToiThieu, PhanTramGiamToiDa, GiaBanThuCong, TuDongDieuChinhGia, LaGiaiCuuTrongNgay, MucDoCanHan, TrangThai)
  OUTPUT inserted.MaLo SELECT MaSanPham, 'E2E-FIX-${runId}', DonViTinh, DATEADD(day,-1,SYSUTCDATETIME()), DATEADD(day,40,SYSUTCDATETIME()), 1000, 1000, 0, 10, 50, 100000, 0, 0, 'NORMAL', 'ACTIVE' FROM LoSanPham WHERE MaLo=${src}`));

async function place(method) {
  await api("PUT", "/api/cart/items", token, { maLo: lot, soLuong: 1 });
  const r = await api("POST", "/api/orders/checkout", token, { phuongThucThanhToan: method, maLoList: [lot], stores: [{ maCuaHang: 1, loaiNhanHang: "DELIVERY", maDiaChi: address.maDiaChi, loaiDichVu: "STANDARD" }] });
  if (r.status >= 300) throw new Error(r.text);
  return { id: r.json.orders[0].maDonHang, group: r.json.maNhomDonHang };
}
async function payMomo(group) {
  const { createHmac } = await import("node:crypto");
  const { readFileSync } = await import("node:fs");
  const [g] = sql(`SELECT MaDonHangDoiTac, MaYeuCau, SoTien FROM GiaoDichThanhToan WHERE MaNhomDonHang='${group}'`);
  const cfg = JSON.parse(readFileSync(new URL("../api-v2/appsettings.json", import.meta.url), "utf8").replace(/^﻿/, "")).MoMoV2;
  const x = { partnerCode: cfg.PartnerCode, orderId: g[0], requestId: g[1], amount: num(g[2]), orderInfo: `StillGood ${group}`, orderType: "momo_wallet", transId: Math.floor(Math.random() * 1e12), resultCode: 0, message: "Successful.", payType: "qr", responseTime: Date.now(), extraData: "" };
  const raw = `accessKey=${cfg.AccessKey}&amount=${x.amount}&extraData=${x.extraData}&message=${x.message}&orderId=${x.orderId}&orderInfo=${x.orderInfo}&orderType=${x.orderType}&partnerCode=${x.partnerCode}&payType=${x.payType}&requestId=${x.requestId}&responseTime=${x.responseTime}&resultCode=${x.resultCode}&transId=${x.transId}`;
  x.signature = createHmac("sha256", cfg.SecretKey).update(raw).digest("hex");
  await api("POST", "/api/payments/momo-ipn", null, x);
}
const act = async (s, van, action, extra = {}) => { const r = await api("POST", `/api/shipper/shipments/${van}/actions`, s.token, { action, ...extra }, { "Idempotency-Key": randomUUID() }); if (r.status >= 300) throw new Error(`${action} ${r.status} ${r.text}`); };
async function upTo(state, method = "CASH", shipper = S.ghn1) {
  const o = await place(method);
  if (method === "MOMO") await payMomo(o.group);
  if (state === "WAITING") return o.id;
  await sellerReady(seller, o.id);
  const van = shipmentOf(o.id).van;
  if (state === "READY_FOR_PICKUP") return o.id;
  await act(shipper, van, "ACCEPT");
  if (state === "ASSIGNED") return o.id;
  await act(shipper, van, "PICKUP");
  if (state === "PICKED_UP") return o.id;
  await act(shipper, van, "START_TRANSIT");
  if (state === "IN_TRANSIT") return o.id;
  await act(shipper, van, "START_DELIVERY");
  if (state === "OUT_FOR_DELIVERY") return o.id;
  const fail = async (reason) => act(shipper, van, "FAIL_DELIVERY", { failureReason: reason, note: "ghi chú nội bộ" });
  if (state === "DELIVERED") {
    const up = await api("POST", `/api/shipper/shipments/${van}/proof`, shipper.token, proofForm(JPEG)); if (up.status >= 300) throw new Error(up.text);
    await act(shipper, van, "COMPLETE_DELIVERY", { codConfirmed: method === "CASH" });
    return o.id;
  }
  await fail("CUSTOMER_NOT_HOME");
  if (state === "DELIVERY_FAILED") return o.id;
  await act(shipper, van, "RESCHEDULE", { rescheduleAt: new Date(Date.now() + 5 * 3600e3).toISOString() });
  if (state === "RESCHEDULED") return o.id;
  // RETURNING / RETURNED: refused parcel allows an immediate return
  sql(`UPDATE DonGiaoTanNoi SET ThoiGianHenGiaoLai=DATEADD(minute,30,SYSUTCDATETIME()) WHERE MaDonHang=${o.id}`);
  await act(shipper, van, "START_DELIVERY");
  await fail("CUSTOMER_REJECTED");
  await act(shipper, van, "START_RETURN");
  if (state === "RETURNING") return o.id;
  await act(shipper, van, "ARRIVE_RETURN");
  const r = await api("POST", `/api/shipping/orders/${o.id}/return/confirm`, seller, undefined, { "Idempotency-Key": randomUUID() });
  if (r.status >= 300) throw new Error(r.text);
  return o.id;
}
const plan = [["WAITING", "CASH"], ["READY_FOR_PICKUP", "CASH"], ["ASSIGNED", "CASH"], ["IN_TRANSIT", "CASH"], ["OUT_FOR_DELIVERY", "CASH"], ["DELIVERY_FAILED", "CASH"], ["RESCHEDULED", "CASH"], ["RETURNING", "MOMO"], ["RETURNED", "MOMO"], ["DELIVERED", "CASH"]];
const out = { buyer: buyerName };
const pool = [S.ghn1, S.ghn2, S.ghn3];
let turn = 0;
for (const [state, method] of plan) out[state] = await upTo(state, method, pool[turn++ % 3]);
console.log(JSON.stringify(out));
