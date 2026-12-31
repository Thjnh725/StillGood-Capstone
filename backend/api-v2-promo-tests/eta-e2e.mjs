// End-to-end checks for the estimated delivery time (ETA). Drives the RUNNING api-v2 over HTTP and reads the books from
// the local SQL Server. Needs the same setup as ship-e2e.mjs (API on :5099 in Development, seller1/seller2, sqlcmd).
//
//   node eta-e2e.mjs
//
// It temporarily sets coordinates on store 1 and on the test buyers' addresses (to exercise the distance bands) and
// restores them at the end. Everything it creates is tagged E2E and lives in the LOCAL database only.
import { api, sql, one, num, login, PASSWORD } from "./ship-lib.mjs";

let passes = 0, failures = 0;
const check = (ok, name, detail = "") => { if (ok) { passes++; console.log(`PASS ${name}`); } else { failures++; console.log(`FAIL ${name}${detail ? "  -> " + detail : ""}`); } };
const section = (t) => console.log(`\n# ${t}`);
const HOUR = 3600e3;
const OTHER_STORE = 12;
const runId = Date.now().toString(36).toUpperCase().slice(-6);
let seq = 0, lotSeq = 0;

async function newBuyer(tag) {
  const username = `e2ee${runId.toLowerCase()}${tag}${++seq}`;
  const reg = await api("POST", "/api/auth/register/buyer", null, { username, password: PASSWORD, fullName: `E2E eta ${tag}`, email: `${username}@test.com`, phoneNumber: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` });
  if (reg.status >= 300) throw new Error(`register failed ${reg.status} ${reg.text}`);
  const token = await login("buyer", username);
  const addr = await api("POST", "/api/addresses", token, { diaChi: "12 Nguyễn Huệ, Quận 1, TP.HCM", tenNguoiNhan: `Khách ${tag}`, sdt: "0912345678", macDinh: true });
  if (addr.status >= 300) throw new Error(`address failed ${addr.status} ${addr.text}`);
  return { username, token, address: addr.json.maDiaChi };
}
function ensureLot(store, days = 40, hours = null) {
  const src = num(one(`SELECT TOP 1 l.MaLo FROM LoSanPham l JOIN SanPham p ON p.MaSanPham=l.MaSanPham WHERE p.MaCuaHang=${store} AND p.GiaGoc>=150000 AND l.TrangThai='ACTIVE' ORDER BY l.MaLo`));
  const expiry = hours == null ? `DATEADD(day,${days},SYSUTCDATETIME())` : `DATEADD(hour,${hours},SYSUTCDATETIME())`;
  return num(one(`INSERT INTO LoSanPham (MaSanPham, MaLoCuaNguoiBan, DonViTinh, NgayNhap, HanSuDung, SoLuongNhap, SoLuongTon, SoLuongDaGiu, PhanTramGiamToiThieu, PhanTramGiamToiDa, GiaBanThuCong, TuDongDieuChinhGia, LaGiaiCuuTrongNgay, MucDoCanHan, TrangThai)
    OUTPUT inserted.MaLo SELECT MaSanPham, 'E2E-ETA-${runId}-${store}-${++lotSeq}', DonViTinh, DATEADD(day,-1,SYSUTCDATETIME()), ${expiry}, 1000, 1000, 0, 10, 50, 100000, 0, 0, 'NORMAL', 'ACTIVE' FROM LoSanPham WHERE MaLo=${src}`));
}
function nextPickup() {
  const now = Date.now();
  const candidates = [];
  for (let d = 0; d <= 3; d++) {
    const day = new Date(now + 7 * HOUR + d * 24 * HOUR);
    const ngayNhan = day.toISOString().slice(0, 10);
    for (const [id, from] of sql(`SELECT MaKhungGio, CONVERT(varchar(8), GioBatDau) FROM KhungGioNhanHang WHERE MaCuaHang=1 AND Thu=${day.getUTCDay() + 1} AND NgayApDung IS NULL AND TrangThai='ACTIVE'`)) {
      const startUtc = Date.parse(`${ngayNhan}T${from}Z`) - 7 * HOUR;
      if (startUtc > now + 30 * 60e3 && startUtc < now + 47 * HOUR) candidates.push({ maCuaHang: 1, maKhungGio: num(id), ngayNhan });
    }
  }
  if (!candidates.length) return null;
  return candidates[0];
}
const utc = (s) => Date.parse(String(s).replace(" ", "T").replace(/Z?$/, "Z"));
const dbEta = (orderId) => utc(one(`SELECT CONVERT(varchar(19), ThoiGianGiaoDuKien, 126) FROM DonGiaoTanNoi WHERE MaDonHang=${orderId}`));
const near = (a, b, ms = 3000) => Math.abs(a - b) <= ms;

async function checkout(buyer, stores, lots, method = "CASH", extra = {}) {
  for (const l of lots) await api("PUT", "/api/cart/items", buyer.token, { maLo: l, soLuong: 1 });
  const before = Date.now();
  const res = await api("POST", "/api/orders/checkout", buyer.token, { phuongThucThanhToan: method, maLoList: lots, stores, ...extra });
  return { res, before, after: Date.now() };
}
const delivery = (buyer, store = 1, service = "STANDARD") => ({ maCuaHang: store, loaiNhanHang: "DELIVERY", maDiaChi: buyer.address, loaiDichVu: service });
const quote = (buyer, store, service, extra = {}) => api("POST", "/api/shipping/calculate-fee", buyer.token, { maCuaHang: store, maDiaChi: buyer.address, trongLuongGram: 500, loaiDichVu: service, ...extra });

const [store1] = sql(`SELECT ViDo, KinhDo FROM CuaHang WHERE MaCuaHang=1`);
let buyer, buyer2;
const COORD = { store: [10.7769, 106.7009], near: [10.7769, 106.7009], mid: [10.8489, 106.7009], far: [10.8849, 106.7009] }; // 0 km, ~8 km, ~12 km
function setCoords(kind) {
  sql(`UPDATE CuaHang SET ViDo=${COORD.store[0]}, KinhDo=${COORD.store[1]} WHERE MaCuaHang=1`);
  for (const b of [buyer, buyer2]) sql(`UPDATE DiaChiNguoiMua SET ViDo=${COORD[kind][0]}, KinhDo=${COORD[kind][1]} WHERE MaDiaChi=${b.address}`);
}
function restore() {
  sql(`UPDATE CuaHang SET ViDo=${store1[0] || "NULL"}, KinhDo=${store1[1] || "NULL"} WHERE MaCuaHang=1`);
}

async function main() {
  buyer = await newBuyer("a");
  buyer2 = await newBuyer("b");
  const lot1 = ensureLot(1), lot2 = ensureLot(OTHER_STORE);

  section("A-C. STANDARD preview by distance (server-computed range)");
  const expect = { STANDARD: { near: [24, 48], mid: [30, 54], far: [36, 60] }, EXPRESS: { near: [4, 8], mid: [6, 10], far: [8, 12] } };
  for (const service of ["STANDARD", "EXPRESS"]) {
    for (const kind of ["near", "mid", "far"]) {
      setCoords(kind);
      const t0 = Date.now();
      const q = await quote(buyer, 1, service);
      const [lo, hi] = expect[service][kind];
      check(q.status === 200 && near(utc(q.json.duKienGiaoTu), t0 + lo * HOUR, 60e3) && near(utc(q.json.duKienGiaoDen), t0 + hi * HOUR, 60e3),
        `preview ${service} ${kind} (${q.json?.khoangCachKm} km) = +${lo}..${hi} h`, JSON.stringify(q.json));
      check(/Z$/.test(q.json.duKienGiaoTu ?? ""), `preview ${service} ${kind} sends an explicit-UTC timestamp`, q.json?.duKienGiaoTu);
    }
  }

  section("G. Missing coordinates fall back to 5 km (no extra hours)");
  sql(`UPDATE DiaChiNguoiMua SET ViDo=NULL, KinhDo=NULL WHERE MaDiaChi=${buyer.address}`);
  const qf = await quote(buyer, 1, "STANDARD");
  check(qf.json.khoangCachKm === 5 && near(utc(qf.json.duKienGiaoDen), Date.now() + 48 * HOUR, 60e3), "missing buyer coordinates: 5 km and 24-48 h", JSON.stringify(qf.json));

  section("J,K. Preview == snapshot; client values cannot override");
  setCoords("mid");
  const prev = await quote(buyer, 1, "EXPRESS", { duKienGiaoTu: "2020-01-01T00:00:00Z", duKienGiaoDen: "2020-01-01T00:00:00Z", thoiGianGiaoDuKien: "2020-01-01T00:00:00Z" });
  check(near(utc(prev.json.duKienGiaoDen), Date.now() + 10 * HOUR, 60e3), "preview ignores client-supplied ETA fields", JSON.stringify(prev.json));
  const c1 = await checkout(buyer, [{ ...delivery(buyer, 1, "EXPRESS"), duKienGiaoTu: "2020-01-01T00:00:00Z", duKienGiaoDen: "2020-01-01T00:00:00Z" }], [lot1], "CASH", { thoiGianGiaoDuKien: "2020-01-01T00:00:00Z" });
  check(c1.res.status < 300, "checkout accepted", c1.res.text);
  const o1 = c1.res.json.orders[0].maDonHang;
  const snap1 = dbEta(o1);
  check(snap1 >= c1.before + 10 * HOUR - 2000 && snap1 <= c1.after + 10 * HOUR + 2000, "snapshot = checkout time + EXPRESS 8 h + 2 h (8 km), client dates ignored", new Date(snap1).toISOString());
  check(near(snap1, utc(prev.json.duKienGiaoDen), 120e3), "snapshot equals the upper bound the preview showed (same calculator)");

  section("I-subset. Snapshot is never recomputed (GET, rule/coordinate change)");
  sql(`UPDATE CuaHang SET ViDo=${COORD.far[0] + 1}, KinhDo=${COORD.far[1]} WHERE MaCuaHang=1`);
  const get1 = await api("GET", `/api/shipping/orders/${o1}/shipment`, buyer.token);
  check(get1.status === 200 && near(utc(get1.json.thoiGianGiaoDuKien), snap1, 1000), "GET returns the stored ETA after the store moved", JSON.stringify(get1.json?.thoiGianGiaoDuKien));
  check(dbEta(o1) === snap1, "database value unchanged after the store moved");
  const getAgain = await api("GET", `/api/shipping/orders/${o1}/shipment`, buyer.token);
  check(getAgain.json.thoiGianGiaoDuKien === get1.json.thoiGianGiaoDuKien, "two GETs return the same value");
  setCoords("mid");

  section("H. Multi-store: separate ETA per shop/order");
  const c2 = await checkout(buyer2, [delivery(buyer2, 1, "EXPRESS"), delivery(buyer2, OTHER_STORE, "STANDARD")], [lot1, lot2]);
  check(c2.res.status < 300 && c2.res.json.orders?.length === 2, "two orders from one checkout", c2.res.text?.slice(0, 200));
  if (c2.res.status < 300) {
    const byStore = Object.fromEntries(c2.res.json.orders.map((o) => [o.maCuaHang, o.maDonHang]));
    const e1 = dbEta(byStore[1]), e2 = dbEta(byStore[OTHER_STORE]);
    check(near(e1, c2.before + 10 * HOUR, 60e3), "store 1 EXPRESS ETA is its own (+10 h at 8 km)", new Date(e1).toISOString());
    check(e2 > c2.before + 40 * HOUR, "other store STANDARD ETA is its own (>= 24-48 h, never the EXPRESS one)", new Date(e2).toISOString());
    check(e1 !== e2, "the two orders keep different ETAs");
  }

  section("F. STORE_PICKUP has no delivery ETA (pickup slot is the time)");
  const slot = nextPickup();
  if (!slot) console.log("SKIP no pickup slot inside the 48 h window right now");
  else {
    const cp = await checkout(buyer, [{ maCuaHang: 1, loaiNhanHang: "STORE_PICKUP", pickupSlot: slot }], [lot1]);
    check(cp.res.status < 300, "pickup checkout accepted", cp.res.text?.slice(0, 200));
    if (cp.res.status < 300) {
      const id = cp.res.json.orders[0].maDonHang;
      check(num(one(`SELECT COUNT(*) FROM DonGiaoTanNoi WHERE MaDonHang=${id}`)) === 0, "no delivery row, so no ETA is stored");
      console.log("NOTE pickup order keeps its pickup slot as the time; PickupSlotService untouched");
    }
  }

  section("L. Reschedule keeps the original ETA snapshot and exposes the new appointment");
  sql(`UPDATE DonGiaoTanNoi SET ThoiGianHenGiaoLai=DATEADD(day,1,SYSUTCDATETIME()) WHERE MaDonHang=${o1}`);
  const get2 = await api("GET", `/api/shipping/orders/${o1}/shipment`, buyer.token);
  check(near(utc(get2.json.thoiGianGiaoDuKien), snap1, 1000) && !!get2.json.thoiGianHenGiaoLai, "ETA snapshot untouched while thoiGianHenGiaoLai is present");

  section("O. Near-expiry behaviour is unchanged (report only)");
  const lotSoon = ensureLot(1, 0, 10);
  const cs = await checkout(buyer2, [delivery(buyer2, 1, "STANDARD")], [lotSoon]);
  if (cs.res.status < 300) {
    const id = cs.res.json.orders[0].maDonHang;
    const eta = dbEta(id);
    const exp = utc(one(`SELECT CONVERT(varchar(19), HanSuDung, 126) FROM LoSanPham WHERE MaLo=${lotSoon}`));
    check(eta > exp, "checkout still succeeds although ETA upper bound is after HanSuDung (no policy applied in V1)", `${new Date(eta).toISOString()} vs ${new Date(exp).toISOString()}`);
  } else console.log(`NOTE existing rules already refuse this lot at checkout: ${cs.res.status} ${cs.res.text?.slice(0, 160)}`);

  console.log(`\n${passes} passed, ${failures} failed`);
}

try { await main(); } catch (e) { failures++; console.log(`FAIL ${e.stack}`); }
finally {
  restore();
}
process.exit(failures ? 1 : 0);
