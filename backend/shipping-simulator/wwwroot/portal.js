// StillGood Shipper Portal. Plain ES module, no build step. It never decides what a parcel may do: it shows what the
// marketplace API reports (allowedActions) and sends ACTIONS with the shipper's own token. Illegal moves come back as 409.
import { shipmentPage } from "./shipment-list.mjs";
const SESSION_KEY = "stillgood:shipper-session";
const TABS = [
  { id: "pickup", label: "Chờ lấy" },
  { id: "transit", label: "Đang vận chuyển" },
  { id: "delivering", label: "Đang giao" },
  { id: "redeliver", label: "Giao lại" },
  { id: "return", label: "Hoàn hàng" },
  { id: "done", label: "Hoàn thành" },
];
const STATUS = {
  WAITING_ASSIGNMENT: ["Chờ cửa hàng", "", "○"],
  READY_FOR_PICKUP: ["Chờ lấy hàng", "info", "●"],
  ASSIGNED: ["Đã nhận đơn", "info", "●"],
  PICKED_UP: ["Đã lấy hàng", "info", "▲"],
  IN_TRANSIT: ["Đang vận chuyển", "info", "▲"],
  OUT_FOR_DELIVERY: ["Đang giao", "info", "➤"],
  DELIVERED: ["Đã giao", "ok", "✓"],
  DELIVERY_FAILED: ["Giao thất bại", "bad", "✕"],
  RESCHEDULED: ["Hẹn giao lại", "warn", "◷"],
  RETURNING: ["Đang hoàn hàng", "warn", "↩"],
  RETURNED: ["Đã hoàn", "ok", "✓"],
  CANCELLED: ["Đã hủy", "bad", "✕"],
};
const REASONS = [
  ["CUSTOMER_UNREACHABLE", "Không liên lạc được với người nhận"],
  ["CUSTOMER_NOT_HOME", "Người nhận không có nhà"],
  ["CUSTOMER_RESCHEDULE", "Người nhận hẹn giao lại vào lúc khác"],
  ["CUSTOMER_REJECTED", "Người nhận từ chối nhận hàng"],
  ["WRONG_ADDRESS", "Địa chỉ giao hàng chưa chính xác"],
  ["DELIVERY_ISSUE", "Gặp sự cố trong quá trình giao hàng"],
  ["OTHER", "Lý do khác"],
];
const MAX_ATTEMPTS = 3;

const $app = document.getElementById("app");
const $toast = document.getElementById("toast");
let apiBase = "";
let session = readSession();
let me = null;
let tab = "pickup";
let searchQuery = "";
let sortOrder = "newest";
let listPage = 1;
let lists = {};
let loadError = null;
let loading = false;
let detail = null;
let detailError = null;
let refreshTimer = null;
const pendingKeys = new Map();      // one Idempotency-Key per user action; kept until it succeeds so a retry is safe

function readSession() { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null"); } catch { return null; } }
function writeSession(s) { try { s ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) : sessionStorage.removeItem(SESSION_KEY); } catch { /* storage may be blocked */ } }

// ---------- tiny DOM helper (text only: data never goes through innerHTML)
function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c.nodeType ? c : document.createTextNode(String(c)));
  return node;
}
const money = (n) => new Intl.NumberFormat("vi-VN").format(Number(n ?? 0)) + " ₫";
const when = (iso) => iso ? new Date(iso.endsWith("Z") || iso.includes("+") ? iso : iso + "Z").toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
function toast(message, isError = false) {
  $toast.textContent = message; $toast.className = "toast" + (isError ? " err" : ""); $toast.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { $toast.hidden = true; }, 4200);
}
function badge(status) {
  const [label, kind, icon] = STATUS[status] ?? [status, "", "•"];
  return h("span", { class: `badge ${kind}` }, h("span", { "aria-hidden": "true" }, icon), label);
}

// ---------- API
async function api(path, { method = "GET", body, key, form } = {}) {
  const headers = {};
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  let res;
  try {
    res = await fetch(`${apiBase}${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  } catch {
    throw Object.assign(new Error("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại."), { network: true });
  }
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (res.status === 401 && session) { logout(true); throw new Error("Phiên đăng nhập đã hết hạn."); }
  if (!res.ok) throw Object.assign(new Error(json?.message ?? `Lỗi ${res.status}`), { status: res.status, code: json?.code });
  return json;
}

function logout(expired = false) {
  session = null; me = null; lists = {}; detail = null; writeSession(null); clearInterval(refreshTimer);
  render(); if (expired) toast("Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.", true);
}

// ---------- data
async function loadHome() {
  loading = true; loadError = null; render();
  try {
    me = await api("/api/shipper/me");
    const results = await Promise.all(TABS.map((t) => api(`/api/shipper/shipments?tab=${t.id}`)));
    TABS.forEach((t, i) => { lists[t.id] = results[i]; });
  } catch (e) { loadError = e.message; }
  loading = false; render();
}
async function silentRefresh() {
  if (!session || detail || document.querySelector(".scrim")) return;
  try {
    me = await api("/api/shipper/me");
    const results = await Promise.all(TABS.map((t) => api(`/api/shipper/shipments?tab=${t.id}`)));
    TABS.forEach((t, i) => { lists[t.id] = results[i]; });
    loadError = null; render();
  } catch { /* keep what is on screen */ }
}
async function openDetail(code) {
  detailError = null; detail = { loading: true, code }; render();
  try { detail = await api(`/api/shipper/shipments/${encodeURIComponent(code)}`); detail.code = code; }
  catch (e) { detail = { code, error: true }; detailError = e.message; }
  render();
}
function closeDetail() { detail = null; detailError = null; loadHome(); }

// An action = one user intention. The same key is re-sent on retry, so a double tap or a dropped connection can
// never apply it twice.
async function act(code, action, extra = {}) {
  const sig = `${code}:${action}:${JSON.stringify(extra)}`;
  if (!pendingKeys.has(sig)) pendingKeys.set(sig, crypto.randomUUID());
  try {
    const r = await api(`/api/shipper/shipments/${encodeURIComponent(code)}/actions`, { method: "POST", body: { action, ...extra }, key: pendingKeys.get(sig) });
    pendingKeys.delete(sig);
    return r;
  } catch (e) { if (!e.network) pendingKeys.delete(sig); throw e; }
}
async function run(button, code, action, extra, done) {
  button.disabled = true;
  try { await act(code, action, extra); toast("Đã cập nhật."); await openDetail(code); if (done) done(); }
  catch (e) { toast(e.message, true); button.disabled = false; }
}

// ---------- views
function render() {
  const searching = document.activeElement?.id === "shipment-search";
  const caret = searching ? document.activeElement.selectionStart : null;
  document.querySelectorAll(".scrim").forEach(closeSheet);
  $app.replaceChildren(!session ? loginView() : detail ? detailView() : homeView());
  if (searching && !detail) {
    const input = document.getElementById("shipment-search");
    input?.focus(); if (caret != null) input?.setSelectionRange(caret, caret);
  }
}

function loginView() {
  const form = h("form", { class: "login", onsubmit: async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const btn = form.querySelector("button"); btn.disabled = true;
    try {
      const r = await fetch(`${apiBase}/api/auth/login?role=shipper`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: data.get("u"), password: data.get("p") }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message ?? "Đăng nhập không thành công.");
      session = { token: j.accessToken, name: j.fullName }; writeSession(session); startRefresh(); loadHome();
    } catch (err) { toast(err.message === "Failed to fetch" ? "Không kết nối được máy chủ." : err.message, true); btn.disabled = false; }
  } },
    h("h1", { text: "StillGood Shipper" }), h("p", { text: "Đăng nhập bằng tài khoản shipper của bạn." }),
    h("div", { class: "field" }, h("label", { for: "u", text: "Tài khoản" }), h("input", { id: "u", name: "u", type: "text", autocomplete: "username", required: true })),
    h("div", { class: "field" }, h("label", { for: "p", text: "Mật khẩu" }), h("input", { id: "p", name: "p", type: "password", autocomplete: "current-password", required: true, style: "min-height:48px;border:1px solid var(--border-strong);border-radius:10px;padding:8px 12px;width:100%" })),
    h("div", { class: "stack" }, h("button", { class: "btn primary", type: "submit", text: "Đăng nhập" })));
  return form;
}

function topbar(title, sub, back) {
  return h("header", { class: "topbar" },
    back ? h("button", { class: "icon-btn", "aria-label": "Quay lại", onclick: back, text: "←" }) : null,
    h("h1", null, title, sub ? h("span", { class: "sub", text: sub }) : null),
    !back ? h("button", { class: "icon-btn", "aria-label": "Tải lại", onclick: loadHome, text: "⟳" }) : null,
    !back ? h("button", { class: "icon-btn", "aria-label": "Đăng xuất", onclick: () => logout(), text: "⎋" }) : null);
}

function homeView() {
  const total = (me?.dangPhuTrach ?? 0), max = me?.toiDa ?? 5;
  const header = topbar(me?.hoTen ?? session.name ?? "Shipper", me?.tenDVVC ?? "");
  const shell = h("div", { class: "shell dashboard" }, header);
  const main = h("main");
  if (me) {
    const statusSelect = h("select", { "aria-label": "Trạng thái làm việc", onchange: async event => {
      const control = event.target; control.disabled = true;
      try { me = await api("/api/shipper/work-status", { method: "PUT", body: { trangThai: control.value } }); render(); }
      catch (e) { toast(e.message, true); control.value = me.trangThaiLamViec; control.disabled = false; }
    } }, ...[["AVAILABLE", "Sẵn sàng"], ["BUSY", "Bận"], ["OFFLINE", "Nghỉ"]].map(([value, label]) => h("option", { value, selected: me.trangThaiLamViec === value, text: label })));
    header.insertBefore(h("div", { class: "dashboard-work" }, h("span", null, h("b", { text: `${total}/${max}` }), " đơn đang phụ trách"), statusSelect), header.children[1]);
    if (total >= max) main.append(h("div", { class: "banner warn", role: "alert", text: `Bạn đang phụ trách tối đa ${max} đơn. Hoàn tất bớt đơn trước khi nhận thêm.` }));
  }
  main.append(h("div", { class: "tabs", role: "tablist", "aria-label": "Nhóm đơn" }, ...TABS.map((t) => {
    const n = lists[t.id]?.length ?? 0;
    return h("button", { class: "tab", role: "tab", id: `tab-${t.id}`, "aria-selected": String(tab === t.id), "aria-controls": "panel", onclick: () => { tab = t.id; listPage = 1; render(); } }, t.label, h("span", { class: "count", "aria-label": `${n} đơn`, text: n }));
  })));
  const panel = h("div", { id: "panel", role: "tabpanel", "aria-labelledby": `tab-${tab}` });
  if (loadError) panel.append(h("div", { class: "state" }, h("strong", { text: "Không tải được danh sách" }), loadError, h("div", null, h("button", { class: "btn", onclick: loadHome, text: "Thử lại" }))));
  else if (loading && !lists[tab]) panel.append(h("div", { class: "list" }, h("div", { class: "skeleton" }), h("div", { class: "skeleton" })));
  else if (!(lists[tab]?.length)) panel.append(h("div", { class: "state" }, h("strong", { text: "Chưa có đơn" }), emptyHint(tab)));
  else panel.append(shipmentList(lists[tab]));
  main.append(panel);
  shell.append(main);
  return shell;
}
function shipmentList(rows) {
  const result = shipmentPage(rows, searchQuery, sortOrder, listPage);
  listPage = result.page;
  const search = h("input", { id: "shipment-search", type: "search", value: searchQuery, placeholder: "Tìm theo mã đơn, khách hàng...", "aria-label": "Tìm đơn giao hàng", oninput: event => { searchQuery = event.target.value; listPage = 1; render(); } });
  const sort = h("select", { "aria-label": "Sắp xếp đơn giao hàng", onchange: event => { sortOrder = event.target.value; listPage = 1; render(); } },
    ...[["newest", "Đơn mới nhất"], ["cod", "COD cao nhất"], ["retry", "Ưu tiên giao lại"]].map(([value, label]) => h("option", { value, selected: value === sortOrder, text: label })));
  const wrapper = h("div", { class: "shipment-list-view" }, h("div", { class: "shipment-toolbar" }, search, sort));
  if (!result.total) { wrapper.append(h("div", { class: "state", text: "Không tìm thấy đơn phù hợp. Thử mã đơn hoặc tên khác." })); return wrapper; }
  const table = h("table", { class: "shipment-table" },
    h("caption", { class: "visually-hidden", text: "Danh sách đơn giao hàng" }),
    h("thead", null, h("tr", null, ...["Mã đơn", "Dịch vụ", "Điểm lấy", "Điểm giao", "Thu hộ COD", "Trạng thái", "Thao tác"].map(text => h("th", { scope: "col", text })))),
    h("tbody", null, ...result.items.map(shipmentRow)));
  wrapper.append(h("div", { class: "shipment-table-container" }, table));
  wrapper.append(h("nav", { class: "shipment-pagination", "aria-label": "Phân trang đơn giao hàng" },
    h("span", { text: `${(result.page - 1) * 10 + 1}–${Math.min(result.page * 10, result.total)} / ${result.total} đơn` }),
    h("div", null, h("button", { class: "page-btn", disabled: result.page <= 1, onclick: () => { listPage--; render(); }, text: "Trước" }),
      h("span", { text: `Trang ${result.page} / ${result.pages}` }), h("button", { class: "page-btn", disabled: result.page >= result.pages, onclick: () => { listPage++; render(); }, text: "Sau" }))));
  return wrapper;
}
function shipmentRow(s) {
  const cell = (label, ...content) => h("td", { "data-label": label }, ...content);
  const open = () => openDetail(s.maVanDon);
  const accept = s.trangThai === "READY_FOR_PICKUP" && s.allowedActions?.includes("ACCEPT");
  const button = h("button", { class: `row-action${accept ? " primary" : ""}`, type: "button", text: accept ? "Nhận đơn" : "Chi tiết", onclick: event => {
    event.stopPropagation(); if (accept) void run(button, s.maVanDon, "ACCEPT"); else open();
  } });
  const status = badge(s.trangThai); status.classList.add(`status-${s.trangThai.toLowerCase()}`);
  return h("tr", { class: "shipment-row", onclick: open },
    cell("Mã đơn", h("button", { class: "shipment-code", type: "button", title: s.maVanDon, "aria-label": `Chi tiết vận đơn ${s.maVanDon}`, text: `#${s.maVanDon.slice(0, 6)}`, onclick: event => { event.stopPropagation(); open(); } })),
    cell("Dịch vụ", h("span", { class: s.loaiDichVu === "EXPRESS" ? "service-express" : "service-standard", text: s.loaiDichVu === "EXPRESS" ? "Hỏa tốc" : "Tiêu chuẩn" })),
    cell("Điểm lấy", h("div", { class: "shipment-place" }, h("b", { text: s.tenCuaHang, title: s.tenCuaHang }), h("small", { text: s.diaChiLay, title: s.diaChiLay }))),
    cell("Điểm giao", h("div", { class: "shipment-place" }, h("b", { text: s.tenNguoiNhan, title: s.tenNguoiNhan }), h("small", { text: s.diaChiGiao ?? "", title: s.diaChiGiao ?? "" }))),
    cell("Thu hộ COD", h("b", { class: "shipment-cod", text: money(s.soTienCOD) }), s.daThuCOD ? h("small", { class: "cod-note", text: "Đã thu" }) : s.soTienCOD <= 0 ? h("small", { class: "cod-note", text: "Đã thanh toán" }) : null),
    cell("Trạng thái", status, s.thoiGianHenGiaoLai ? h("small", { class: "retry-time", text: when(s.thoiGianHenGiaoLai) }) : null), cell("Thao tác", button));
}
const emptyHint = (t) => ({ pickup: "Khi cửa hàng báo hàng sẵn sàng, đơn sẽ xuất hiện ở đây.", transit: "Đơn bạn đã lấy sẽ hiện ở đây.", delivering: "Đơn đang trên đường giao tới khách.", redeliver: "Đơn giao chưa thành công sẽ hiện ở đây để hẹn giao lại.", return: "Đơn đang hoàn về cửa hàng.", done: "Đơn đã giao hoặc đã hoàn." }[t]);

const NEXT = {
  READY_FOR_PICKUP: "Nhận đơn", ASSIGNED: "Đến lấy hàng", PICKED_UP: "Bắt đầu vận chuyển", IN_TRANSIT: "Bắt đầu giao hàng",
  OUT_FOR_DELIVERY: "Giao hàng hoặc báo thất bại", DELIVERY_FAILED: "Hẹn giao lại hoặc hoàn hàng", RESCHEDULED: "Bắt đầu giao lại", RETURNING: "Trả hàng về cửa hàng",
};
const line = (k, v) => h("div", { class: "line" }, h("span", { class: "k", text: k }), h("span", { class: "v", text: v }));
const codBox = (s) => s.soTienCOD > 0
  ? h("div", { class: `cod${s.daThuCOD ? " paid" : ""}` }, h("span", { text: s.daThuCOD ? "Đã thu hộ" : "Thu hộ (COD)" }), h("span", { text: money(s.soTienCOD) }))
  : h("div", { class: "cod paid" }, h("span", { text: "Đã thanh toán" }), h("span", { text: "Không thu tiền" }));

function detailView() {
  const shell = h("div", { class: "shell" }, topbar(detail.code, null, closeDetail));
  const main = h("main");
  shell.append(main);
  if (detail.loading) { main.append(h("div", { class: "skeleton" })); return shell; }
  if (detail.error) { main.append(h("div", { class: "state" }, h("strong", { text: "Không mở được đơn" }), detailError ?? "", h("div", null, h("button", { class: "btn", onclick: () => openDetail(detail.code), text: "Thử lại" })))); return shell; }
  const s = detail.shipment;
  main.append(h("div", { class: "section" },
    h("div", { class: "row" }, badge(s.trangThai), h("span", { class: "muted", text: `Lần giao ${s.soLanGiao}/${MAX_ATTEMPTS}` })),
    attemptDots(s),
    s.lyDoGiaoThatBai && ["DELIVERY_FAILED", "RESCHEDULED", "RETURNING"].includes(s.trangThai) ? h("p", { class: "hint", text: `Lý do gần nhất: ${s.lyDoGiaoThatBai}` }) : null,
    s.thoiGianHenGiaoLai && s.trangThai === "RESCHEDULED" ? h("p", { class: "hint", text: `Hẹn giao lúc ${when(s.thoiGianHenGiaoLai)}` }) : null));
  main.append(h("div", { class: "section" }, h("h2", { text: "Lấy hàng tại" }),
    h("div", { text: detail.pickup.tenCuaHang, style: "font-weight:700" }), h("div", { class: "muted", text: detail.pickup.diaChi }),
    detail.pickup.hotline ? h("a", { class: "call", href: `tel:${detail.pickup.hotline}`, text: `Gọi cửa hàng ${detail.pickup.hotline}` }) : null));
  main.append(h("div", { class: "section" }, h("h2", { text: "Giao tới" }),
    h("div", { text: detail.dropoff.tenNguoiNhan, style: "font-weight:700" }), h("div", { class: "muted", text: detail.dropoff.diaChiNhan ?? "" }),
    detail.dropoff.ghiChu ? h("div", { class: "hint", text: `Ghi chú của khách: ${detail.dropoff.ghiChu}` }) : null,
    h("a", { class: "call", href: `tel:${detail.dropoff.sdtNguoiNhan}`, text: `Gọi người nhận ${detail.dropoff.sdtNguoiNhan}` })));
  main.append(h("div", { class: "section" }, h("h2", { text: "Hàng hóa" }), ...detail.items.map((i) => {
    const photo = h("div", { class: "goods-photo", text: "Không có ảnh" });
    if (i.hinhAnh && /^https?:\/\//i.test(i.hinhAnh)) photo.replaceChildren(h("img", {
      src: i.hinhAnh, alt: i.ten, loading: "lazy", onerror: () => photo.replaceChildren(document.createTextNode("Không tải được ảnh")),
    }));
    return h("div", { class: "goods-item" }, photo, h("div", { class: "goods-copy" }, h("b", { text: i.ten }), h("span", { class: "muted", text: `Số lượng: ${i.soLuong}` })));
  })));
  main.append(codBox(s));
  main.append(actionArea(s));
  main.append(h("div", { class: "section", style: "margin-top:14px" }, h("h2", { text: "Lịch sử" }),
    h("ul", { class: "timeline" }, ...[...detail.history].reverse().map((e) => h("li", null, e.ghiChu ?? e.trangThai, h("time", { text: when(e.thoiGian) }))))));
  return shell;
}

function attemptDots(s) {
  const dots = [];
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    const a = s.attempts.find((x) => x.soLan === i);
    const cls = !a ? "" : a.ketQua === "SUCCESS" ? "success" : a.ketQua === "FAILED" ? "fail" : "live";
    const sym = !a ? i : a.ketQua === "SUCCESS" ? "✓" : a.ketQua === "FAILED" ? "✕" : "➤";
    dots.push(h("span", { class: `attempt ${cls}`, role: "img", "aria-label": `Lần ${i}: ${!a ? "chưa giao" : a.ketQua === "SUCCESS" ? "thành công" : a.ketQua === "FAILED" ? "thất bại" : "đang giao"}`, text: sym }));
  }
  return h("div", { class: "attempts" }, ...dots);
}

// One main button per state. Anything the API did not list in allowedActions is simply not offered.
function actionArea(s) {
  const code = detail.code, allowed = new Set(s.allowedActions), box = h("div", { class: "stack" });
  const main = (label, action, extra) => h("button", { class: "btn primary", text: label, onclick: (e) => run(e.currentTarget, code, action, extra) });
  const lastReason = s.attempts.at(-1)?.maLyDo;
  const canReturn = s.soLanGiao >= MAX_ATTEMPTS || lastReason === "CUSTOMER_REJECTED";
  switch (s.trangThai) {
    case "READY_FOR_PICKUP": if (allowed.has("ACCEPT")) box.append(main("Nhận đơn này", "ACCEPT")); break;
    case "ASSIGNED": if (detail.mine) box.append(main("Đã lấy hàng", "PICKUP")); break;
    case "PICKED_UP": box.append(main("Bắt đầu vận chuyển", "START_TRANSIT")); break;
    case "IN_TRANSIT": box.append(main("Bắt đầu giao hàng", "START_DELIVERY")); break;
    case "OUT_FOR_DELIVERY":
      box.append(h("button", { class: "btn primary", text: "Giao thành công", onclick: () => deliverSheet(s) }),
        h("button", { class: "btn danger", text: "Giao thất bại", onclick: () => failSheet(s) })); break;
    case "DELIVERY_FAILED":
      box.append(h("button", { class: "btn primary", text: "Hẹn giao lại", disabled: s.soLanGiao >= MAX_ATTEMPTS, onclick: () => rescheduleSheet(s) }));
      if (s.soLanGiao >= MAX_ATTEMPTS) box.append(h("p", { class: "hint", text: "Đã giao đủ 3 lần, chỉ có thể hoàn hàng về cửa hàng." }));
      box.append(main("Bắt đầu hoàn hàng", "START_RETURN"));
      box.lastChild.disabled = !canReturn;
      if (!canReturn) box.append(h("p", { class: "hint", text: "Chỉ hoàn hàng sau 3 lần giao không thành công, hoặc khi người nhận từ chối nhận hàng." }));
      break;
    case "RESCHEDULED": box.append(main("Bắt đầu giao lại", "START_DELIVERY"), h("p", { class: "hint", text: `Có thể bắt đầu từ trước giờ hẹn tối đa 2 giờ (${when(s.thoiGianHenGiaoLai)}).` })); break;
    case "RETURNING":
      if (s.thoiGianHoanVe) box.append(h("div", { class: "banner warn", text: "Đã trả hàng về cửa hàng. Đang chờ cửa hàng xác nhận nhận lại hàng." }));
      else box.append(main("Đã trả hàng về cửa hàng", "ARRIVE_RETURN"));
      break;
    default: break;
  }
  if (me?.laDieuPhoi && ["READY_FOR_PICKUP", "ASSIGNED"].includes(s.trangThai)) box.append(h("button", { class: "btn", text: "Phân công cho shipper khác", onclick: () => assignSheet(s) }));
  return box;
}

// ---------- sheets
function closeSheet(node) { node.cleanup?.(); node.remove(); }
function sheet(title, ...content) {
  const scrim = h("div", { class: "scrim", onclick: (e) => { if (e.target === scrim) closeSheet(scrim); } },
    h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "row" }, h("h2", { text: title }), h("button", { class: "icon-btn", "aria-label": "Đóng", style: "color:var(--text)", onclick: () => closeSheet(scrim), text: "✕" })), ...content));
  document.body.append(scrim);
  scrim.querySelector("input,button.btn,textarea")?.focus();
  return scrim;
}

function deliverSheet(s) {
  const code = detail.code;
  let saved = s.proofs.filter((p) => p.maLanGiao === s.attempts.at(-1)?.maLanGiao);
  let uploading = false, submitting = false, closed = false, pending = null, previewUrl = null;
  const urls = new Set(), controller = new AbortController();
  const gallery = h("div", { class: "proof-gallery" });
  const preview = h("div", { class: "photo" });
  const status = h("p", { class: "hint", role: "status", text: "Chọn ảnh giao hàng. Bạn có thể đổi ảnh trước khi xác nhận." });
  const confirm = h("button", { class: "btn primary", text: "Xác nhận giao thành công" });
  const cod = s.soTienCOD > 0 && !s.daThuCOD;
  const check = cod ? h("input", { type: "checkbox", id: "cod", onchange: sync }) : null;
  const pick = h("span", { text: "📷 Chụp / chọn ảnh giao hàng" });
  function sync() {
    confirm.disabled = submitting || uploading || !(saved.length || pending) || (!!pending && saved.length >= 5) || (cod && !check.checked);
    input.disabled = uploading || submitting;
    gallery.querySelectorAll("button").forEach(b => { b.disabled = uploading || submitting; });
    removePending.disabled = uploading || submitting;
  }
  const removePending = h("button", { type: "button", class: "btn", text: "Bỏ ảnh vừa chọn", onclick: () => {
    pending = null; if (previewUrl) { URL.revokeObjectURL(previewUrl); urls.delete(previewUrl); previewUrl = null; }
    preview.replaceChildren(); pick.textContent = "📷 Chụp / chọn ảnh giao hàng"; sync();
  } });
  const input = h("input", { type: "file", accept: "image/*", capture: "environment", "aria-label": "Chụp hoặc chọn ảnh giao hàng", onchange: async () => {
    const f = input.files[0]; if (!f) return;
    uploading = true; sync(); status.textContent = "Đang xử lý ảnh xem trước…";
    try {
      const blob = await downscale(f);
      if (closed) return;
      if (previewUrl) { URL.revokeObjectURL(previewUrl); urls.delete(previewUrl); }
      pending = blob; previewUrl = URL.createObjectURL(blob); urls.add(previewUrl);
      preview.replaceChildren(h("img", { src: previewUrl, alt: "Ảnh giao hàng đang chọn, chưa gửi" }), removePending);
      status.textContent = saved.length >= 5 ? "Đã có 5 ảnh. Hãy xóa một ảnh cũ trước khi gửi ảnh mới." : "Ảnh chưa gửi. Chọn ảnh khác nếu bị nhầm; ảnh chỉ được tải lên khi xác nhận.";
      pick.textContent = "📷 Chọn ảnh khác";
    } catch (e) { status.textContent = e.message; toast(e.message, true); }
    finally { uploading = false; input.value = ""; sync(); }
  } });
  function renderSaved() {
    gallery.replaceChildren(...saved.map(p => {
      const image = h("img", { alt: "Ảnh bằng chứng đã tải lên" });
      const message = h("span", { class: "hint", text: "Đang tải ảnh…" });
      const card = h("div", { class: "proof-card" }, image, message, h("button", { class: "btn danger", text: "Xóa ảnh này", onclick: async () => {
        uploading = true; sync();
        try {
          await api(`/api/shipper/shipments/${encodeURIComponent(code)}/proof/${p.maBangChung}`, { method: "DELETE" });
          saved = saved.filter(x => x.maBangChung !== p.maBangChung);
          s.proofs = s.proofs.filter(x => x.maBangChung !== p.maBangChung);
          if (!closed) { renderSaved(); status.textContent = "Đã xóa ảnh. Bạn có thể chọn ảnh giao hàng khác."; }
        } catch (e) { toast(e.message, true); }
        finally { uploading = false; sync(); }
      } }));
      fetch(`${apiBase}/api/shipping/proofs/${p.maBangChung}`, { headers: { Authorization: `Bearer ${session?.token}` }, signal: controller.signal })
        .then(async res => { if (!res.ok) throw new Error("Không tải được ảnh bằng chứng."); return res.blob(); })
        .then(blob => { if (!closed && card.isConnected) { const url = URL.createObjectURL(blob); urls.add(url); image.src = url; message.remove(); } })
        .catch(error => { if (!closed) { image.hidden = true; message.textContent = error.message; } });
      return card;
    }));
  }
  confirm.onclick = async () => {
    if (submitting) return;
    submitting = true; sync(); confirm.textContent = "Đang xác nhận…";
    try {
      if (pending) {
        confirm.textContent = "Đang tải ảnh…";
        const form = new FormData(); form.append("file", pending, "pod.jpg"); form.append("capturedAt", new Date().toISOString());
        const proof = await api(`/api/shipper/shipments/${encodeURIComponent(code)}/proof`, { method: "POST", form });
        if (!s.proofs.some(p => p.maBangChung === proof.maBangChung)) s.proofs.push(proof);
        saved = s.proofs.filter(p => p.maLanGiao === s.attempts.at(-1)?.maLanGiao); pending = null;
        if (!closed) {
          if (previewUrl) { URL.revokeObjectURL(previewUrl); urls.delete(previewUrl); previewUrl = null; }
          preview.replaceChildren(); renderSaved(); pick.textContent = "📷 Chụp / chọn ảnh giao hàng";
          status.textContent = "Ảnh đã tải lên. Nếu xác nhận chưa thành công, bạn vẫn có thể xóa ảnh hoặc thử xác nhận lại.";
        }
      }
      if (closed) return;
      await act(code, "COMPLETE_DELIVERY", { codConfirmed: cod ? check.checked : false }); toast("Giao hàng thành công."); await openDetail(code);
    }
    catch (e) { toast(e.message, true); submitting = false; confirm.textContent = "Xác nhận giao thành công"; sync(); }
  };
  const modal = sheet("Giao thành công",
    h("div", { class: "field" }, gallery, h("label", { class: "file-btn" }, pick, input), preview, status),
    cod ? h("label", { class: "choice", for: "cod" }, check, h("span", { text: `Tôi đã thu đủ ${money(s.soTienCOD)} tiền mặt` })) : h("p", { class: "hint", text: "Đơn đã thanh toán, không thu tiền mặt." }),
    h("div", { class: "stack" }, confirm,
      h("p", { class: "hint", text: "Cần có ảnh bằng chứng trước khi xác nhận. Ảnh đã xác nhận giao thành công không thể thay đổi." }),
      cod ? h("p", { class: "hint", text: "Cần tick xác nhận đã thu tiền mặt." }) : null));
  modal.cleanup = () => { closed = true; controller.abort(); urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); };
  renderSaved(); sync();
}

// Phone photos are big: scale to max 1600px and re-encode, which also keeps the upload far below the 5 MB limit.
function downscale(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => b ? resolve(b) : reject(new Error("Không xử lý được ảnh.")), "image/jpeg", 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Tệp không phải ảnh hợp lệ.")); };
    img.src = url;
  });
}

function failSheet(s) {
  let reason = null;
  const note = h("textarea", { id: "note", maxlength: "500", placeholder: "Ghi chú nội bộ cho vận hành (người mua và cửa hàng không thấy)" });
  const submit = h("button", { class: "btn danger", text: "Xác nhận giao thất bại", disabled: true });
  const list = h("div", { role: "radiogroup", "aria-label": "Lý do giao thất bại" }, ...REASONS.map(([code, label]) => {
    const input = h("input", { type: "radio", name: "reason", value: code, id: `r-${code}`, onchange: () => { reason = code; submit.disabled = false; list.querySelectorAll(".choice").forEach((c) => c.classList.toggle("selected", c.contains(input) && input.checked)); } });
    return h("label", { class: "choice", for: `r-${code}` }, input, label);
  }));
  submit.onclick = async () => {
    submit.disabled = true;
    try { await act(detail.code, "FAIL_DELIVERY", { failureReason: reason, note: note.value.trim() || undefined }); toast("Đã ghi nhận giao thất bại."); await openDetail(detail.code); }
    catch (e) { toast(e.message, true); submit.disabled = false; }
  };
  sheet("Giao thất bại", h("p", { class: "hint", text: "Chọn lý do. Người mua sẽ thấy lý do này." }), list, h("div", { class: "field" }, h("label", { for: "note", text: "Ghi chú nội bộ (không bắt buộc)" }), note), h("div", { class: "stack" }, submit));
}

function rescheduleSheet() {
  const pad = (n) => String(n).padStart(2, "0");
  const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(9, 0, 0, 0);
  const input = h("input", { type: "datetime-local", id: "when", value: local(tomorrow), min: local(new Date()) });
  const submit = h("button", { class: "btn primary", text: "Xác nhận hẹn giao lại" });
  const set = (d) => { input.value = local(d); };
  submit.onclick = async () => {
    const at = new Date(input.value);
    if (!(at > new Date())) return toast("Thời gian hẹn phải ở tương lai.", true);
    if (at > new Date(Date.now() + 7 * 864e5)) return toast("Chỉ hẹn trong vòng 7 ngày.", true);
    submit.disabled = true;
    try { await act(detail.code, "RESCHEDULE", { rescheduleAt: at.toISOString() }); toast("Đã hẹn giao lại."); await openDetail(detail.code); }
    catch (e) { toast(e.message, true); submit.disabled = false; }
  };
  sheet("Hẹn giao lại", h("div", { class: "field" }, h("label", { for: "when", text: "Thời gian giao lại" }), input),
    h("div", { class: "chips", style: "margin-top:10px" },
      h("button", { class: "chip", type: "button", onclick: () => set(new Date(Date.now() + 36e5)), text: "Sau 1 giờ" }),
      h("button", { class: "chip", type: "button", onclick: () => set(tomorrow), text: "Ngày mai 9:00" })),
    h("div", { class: "stack" }, submit));
}

async function assignSheet() {
  let shippers = [];
  try { shippers = await api("/api/dispatch/shippers"); } catch (e) { return toast(e.message, true); }
  const select = h("select", { id: "who" }, ...shippers.filter((x) => x.trangThaiTaiKhoan === "ACTIVE").map((x) => h("option", { value: x.maShipper, text: `${x.hoTen} — ${x.dangPhuTrach} đơn` })));
  const submit = h("button", { class: "btn primary", text: "Phân công" });
  submit.onclick = async () => {
    submit.disabled = true;
    try { await api(`/api/dispatch/shipments/${encodeURIComponent(detail.code)}/assign`, { method: "POST", body: { shipperId: Number(select.value) }, key: crypto.randomUUID() }); toast("Đã phân công."); await openDetail(detail.code); }
    catch (e) { toast(e.message, true); submit.disabled = false; }
  };
  sheet("Phân công shipper", h("div", { class: "field" }, h("label", { for: "who", text: "Shipper" }), select), h("div", { class: "stack" }, submit));
}

function startRefresh() { clearInterval(refreshTimer); refreshTimer = setInterval(silentRefresh, 15000); }

// ---------- boot
(async () => {
  try { apiBase = (await (await fetch("/config.json")).json()).apiBase; } catch { apiBase = "http://localhost:5099"; }
  if (session) { startRefresh(); loadHome(); } else render();
})();
