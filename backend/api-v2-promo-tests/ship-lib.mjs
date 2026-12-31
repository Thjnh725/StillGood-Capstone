// Shared plumbing for the shipping end-to-end checks: HTTP + SQL helpers, the signed carrier (webhook v2) client,
// shipper accounts, and "drive an order through delivery". Used by ship-e2e.mjs and promo-e2e.mjs.
import { execFileSync } from "node:child_process";
import { createHmac, createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

export const API = process.env.API_URL ?? "http://localhost:5099";
export const DB = process.env.DB_NAME ?? "StillGoodLocal";
export const PASSWORD = "StillGood@123";
export const SHIPPER_PASSWORD = "Shipper@123";
const SETTINGS = new URL("../api-v2/appsettings.json", import.meta.url);
const cfg = () => JSON.parse(readFileSync(SETTINGS, "utf8").replace(/^﻿/, ""));

export function sql(query) {
  const out = execFileSync("sqlcmd", ["-S", "localhost", "-d", DB, "-E", "-C", "-I", "-W", "-h", "-1", "-s", "|", "-b", "-Q", `SET NOCOUNT ON; ${query}`], { encoding: "utf8" });
  return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split("|"));
}
export const one = (query) => sql(query)[0]?.[0];
export const num = (v) => Number(v ?? 0);

export async function api(method, path, token, body, headers = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, json, text, res };
}
export const login = async (role, username, password = PASSWORD) => (await api("POST", `/api/auth/login?role=${role}`, null, { username, password })).json?.accessToken;

// ---- carrier (webhook v2) client: signs exactly like the real carrier systems must
export function carrierHeaders(code, bodyText = "", { ts = Math.floor(Date.now() / 1000), eventId = randomUUID(), secret } = {}) {
  const s = secret ?? cfg().Shipping.CarrierSecrets[code];
  const bodyHash = createHash("sha256").update(bodyText).digest("hex");
  const signature = createHmac("sha256", s).update(`${ts}.${eventId}.${bodyHash}`).digest("hex");
  return { "X-Carrier-Code": code, "X-Timestamp": String(ts), "X-Event-Id": eventId, "X-Signature": signature, eventId };
}
export async function carrierEvent(code, event, opts = {}) {
  const bodyText = JSON.stringify(event);
  const h = carrierHeaders(code, bodyText, opts);
  const { eventId, ...headers } = h;
  const r = await fetch(`${API}/api/shipping/carrier/events`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: bodyText });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: r.status, json, text, eventId };
}
export async function carrierGet(code, path, opts = {}) {
  const { eventId, ...headers } = carrierHeaders(code, "", opts);
  const r = await fetch(`${API}/api/shipping/carrier/${path}`, { headers });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: r.status, json, text };
}

// ---- shipper accounts (created through the admin API, so the password hashing is the real one)
export const SHIPPERS = [
  { key: "ghn1", carrier: "GHN", taiKhoan: "e2e_ghn1", hoTen: "Trần Văn Một", sdt: "0901000001" },
  { key: "ghn2", carrier: "GHN", taiKhoan: "e2e_ghn2", hoTen: "Lê Văn Hai", sdt: "0901000002" },
  { key: "ghn3", carrier: "GHN", taiKhoan: "e2e_ghn3", hoTen: "Phạm Văn Ba", sdt: "0901000003" },
  { key: "dispatch", carrier: "GHN", taiKhoan: "e2e_dispatch", hoTen: "Điều Phối GHN", sdt: "0901000009", dieuPhoi: true },
  { key: "ghtk1", carrier: "GHTK", taiKhoan: "e2e_ghtk1", hoTen: "Ngô Thị Tư", sdt: "0902000001" },
];
export async function ensureShippers() {
  const admin = await login("admin", "admin");
  const out = {};
  for (const s of SHIPPERS) {
    let id = one(`SELECT MaShipper FROM NguoiGiaoHang WHERE TaiKhoan='${s.taiKhoan}'`);
    if (!id) {
      const carrierId = one(`SELECT MaDVVC FROM DonViVanChuyen WHERE MaDonVi='${s.carrier}'`);
      const r = await api("POST", "/api/admin/shippers", admin, { maDVVC: num(carrierId), hoTen: s.hoTen, sdt: s.sdt, taiKhoan: s.taiKhoan, matKhau: SHIPPER_PASSWORD, laDieuPhoi: !!s.dieuPhoi });
      if (r.status >= 300) throw new Error(`create shipper ${s.taiKhoan} failed ${r.status} ${r.text}`);
      id = String(r.json.maShipper);
    }
    out[s.key] = { ...s, id: num(id), token: await login("shipper", s.taiKhoan, SHIPPER_PASSWORD) };
  }
  return out;
}

// ---- a one-pixel JPEG / PNG / WEBP (real signatures) for proof uploads
export const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64");
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
export const WEBP = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
export function proofForm(buffer, name = "photo.jpg", type = "image/jpeg") {
  const f = new FormData();
  f.append("file", new Blob([buffer], { type }), name);
  return f;
}

// ---- drive a parcel
export const shipmentOf = (orderId) => {
  const [r] = sql(`SELECT MaVanDon, TrangThaiVanChuyen, ISNULL(MaShipper,0), MaDVVC, PhienBanQuyTrinh FROM DonGiaoTanNoi WHERE MaDonHang=${orderId}`);
  return { van: r[0], status: r[1], shipper: num(r[2]), carrier: num(r[3]), version: num(r[4]) };
};
export const carrierCode = (carrierId) => one(`SELECT MaDonVi FROM DonViVanChuyen WHERE MaDVVC=${carrierId}`);

// Seller side up to "ready": CONFIRMED -> PREPARING -> READY_FOR_DELIVERY.
export async function sellerReady(sellerToken, orderId) {
  for (const to of ["CONFIRMED", "PREPARING", "READY_FOR_DELIVERY"]) {
    const r = await api("PATCH", `/api/orders/${orderId}/status`, sellerToken, { trangThai: to, lyDo: "e2e" });
    if (r.status >= 300) throw new Error(`seller ${to} failed ${r.status} ${r.text}`);
  }
}

// Full successful delivery through the real shipper API (photo included). `shipper` = { token }.
export async function shipperDeliver(shipper, van, { cod = false } = {}) {
  const step = async (action, extra = {}) => {
    const r = await api("POST", `/api/shipper/shipments/${van}/actions`, shipper.token, { action, ...extra }, { "Idempotency-Key": randomUUID() });
    if (r.status >= 300) throw new Error(`shipper ${action} failed ${r.status} ${r.text}`);
    return r;
  };
  await step("ACCEPT");
  await step("PICKUP");
  await step("START_TRANSIT");
  await step("START_DELIVERY");
  const up = await api("POST", `/api/shipper/shipments/${van}/proof`, shipper.token, proofForm(JPEG));
  if (up.status >= 300) throw new Error(`proof upload failed ${up.status} ${up.text}`);
  return step("COMPLETE_DELIVERY", { codConfirmed: cod });
}

// Complete a parcel the way the carrier simulator does (signed webhook v2, no photo; Development + AllowProofBypass).
export async function simulatorDeliver(orderId, shipperId, { cod = false } = {}) {
  const s = shipmentOf(orderId);
  const code = carrierCode(s.carrier);
  const ev = async (action, extra = {}) => {
    const r = await carrierEvent(code, { maVanDon: s.van, action, shipperId, ...extra });
    if (r.status >= 300) throw new Error(`carrier ${action} failed ${r.status} ${r.text}`);
    return r;
  };
  await ev("ASSIGN");
  await ev("PICKUP");
  await ev("START_TRANSIT");
  await ev("START_DELIVERY");
  return ev("COMPLETE_DELIVERY", { proofBypass: true, codConfirmed: cod });
}
