import { Pagination } from "../../../../packages/shared/pagination";
import { useEffect, useState } from "react";
import { Banknote, Check, RefreshCw, X } from "lucide-react";
import { request, list, ApiError, money, num, raw, send, str, type Raw, formatApiDateTime } from "@stillgood/shared/api";
import { LoadingState } from "./review-ui";
import "./withdrawals-admin.css";

const tabs = [["ALL", "Tất cả"], ["CHO_DUYET", "Chờ duyệt"], ["DA_CHI", "Đã chi"], ["TU_CHOI", "Đã từ chối"]] as const;
const statusLabel: Record<string, string> = Object.fromEntries(tabs);
const statusTone: Record<string, string> = { CHO_DUYET: "pending", DA_CHI: "ok", TU_CHOI: "bad" };

export function WithdrawalsAdmin() {
  const [filter, setFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: Raw; error?: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const key = `${filter}:${page}:${pageSize}:${version}`;
  const loading = result?.key !== key;
  const data = result?.key === key ? result.data : undefined;
  const rows = list(data?.items), counts = raw(data?.counts);
  const failure = error || (result?.key === key ? result.error : "");

  useEffect(() => {
    const controller = new AbortController();
    request(`/api/wallet/admin/withdrawals/page?status=${filter}&page=${page}&pageSize=${pageSize}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setResult({ key, data: raw(value) }); })
      .catch(e => { if (!controller.signal.aborted) setResult({ key, error: e instanceof Error ? e.message : "Không tải được danh sách." }); });
    return () => controller.abort();
  }, [key, filter, page, pageSize]);

  async function decide(id: number, trangThai: "DA_CHI" | "TU_CHOI") {
    setBusy(true); setError("");
    try {
      await send(`/api/wallet/admin/withdrawals/${id}`, "PATCH", { trangThai, ghiChu: notes[id]?.trim() || null });
      setNotes(old => { const next = { ...old }; delete next[id]; return next; });
      setVersion(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xử lý được yêu cầu.");
      if (e instanceof ApiError && e.status === 409) setVersion(v => v + 1);
    } finally { setBusy(false); }
  }

  return <section className="review-section withdrawals-admin">
    <header className="review-head">
      <div>
        <h2><Banknote size={20} /> Yêu cầu rút tiền</h2>
        <p className="small">Yêu cầu của cửa hàng bị chế tài được tạm dừng. “Xác nhận đã chi” trừ số dư khả dụng và ghi nhận khoản chuyển tiền thủ công, không tự chuyển khoản.</p>
      </div>
      <button className="secondary" disabled={loading || busy} onClick={() => { setError(""); setVersion(v => v + 1); }}>
        <RefreshCw size={16} className={loading ? "spin" : undefined} /> Làm mới
      </button>
    </header>
    <div className="withdrawal-tabs" role="tablist" aria-label="Trạng thái yêu cầu rút tiền">
      {tabs.map(([id, text], index) => <button key={id} id={`withdrawal-tab-${id}`} type="button" role="tab" aria-selected={filter === id}
        aria-controls="withdrawal-panel" tabIndex={filter === id ? 0 : -1} disabled={busy}
        onClick={() => { setFilter(id); setPage(1); setError(""); }}
        onKeyDown={event => {
          const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!offset && event.key !== "Home" && event.key !== "End") return;
          event.preventDefault();
          const next = tabs[event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + offset + tabs.length) % tabs.length][0];
          setFilter(next); setPage(1); setError(""); document.getElementById(`withdrawal-tab-${next}`)?.focus();
        }}>{text}<span>{loading ? "…" : num(counts[id])}</span></button>)}
    </div>
    {failure && <p className="warning" role="alert">{failure}</p>}
    <div id="withdrawal-panel" role="tabpanel" aria-labelledby={`withdrawal-tab-${filter}`} aria-busy={loading}>
      {loading ? <div className="panel"><LoadingState /></div> : !rows.length ? <div className="panel">
        <p className="small">{failure ? "Không tải được yêu cầu. Vui lòng bấm Làm mới để thử lại." : filter === "ALL" ? "Chưa có yêu cầu rút tiền nào." : `Không có yêu cầu ở trạng thái ${statusLabel[filter].toLowerCase()}.`}</p>
      </div> : <ul className="carrier-list">{rows.map(r => {
        const w = raw(r.w), id = num(w.maRutTien), pending = str(w.trangThai) === "CHO_DUYET", blocked = pending && r.payoutBlocked === true;
        return <li className="panel carrier-row-panel" key={id}>
          <div className="carrier-row">
            <span className="carrier-row-icon" aria-hidden="true"><Banknote size={18} /></span>
            <div className="carrier-row-info">
              <b>{str(r.tenCuaHang) || `Cửa hàng #${num(w.maCuaHang)}`} <span className={`badge ${statusTone[str(w.trangThai)]}`}>
                {blocked ? "Tạm dừng — cửa hàng bị khóa" : statusLabel[str(w.trangThai)] || str(w.trangThai)}
              </span></b>
              <span className="small">Yêu cầu #{id} · Số tiền: <strong>{money(num(w.soTien))}</strong></span>
              <span className="small">Tài khoản nhận tiền: {str(w.taiKhoanNganHang)}</span>
              <span className="small">Yêu cầu lúc: {formatApiDateTime(w.thoiGianYeuCau)}</span>
              {!pending && <span className="small">Xử lý lúc: {w.thoiGianXuLy ? formatApiDateTime(w.thoiGianXuLy) : "—"}</span>}
              {!!w.ghiChu && <span className="small">Ghi chú: {str(w.ghiChu)}</span>}
            </div>
          </div>
          {blocked && <p className="warning" role="status">Cửa hàng đang bị áp dụng chế tài. Yêu cầu được giữ ở trạng thái chờ duyệt, chưa thể xử lý hoặc chi trả. {str(r.lyDoKhoa)}</p>}
          {pending && <>
            <label className="field">Ghi chú (tuỳ chọn)
              <input value={notes[id] || ""} onChange={e => setNotes(old => ({ ...old, [id]: e.target.value }))}
                disabled={busy} maxLength={500} placeholder="Lý do từ chối, mã giao dịch chuyển khoản…" />
            </label>
            <div className="violation-actions">
              <button className="secondary" disabled={busy || blocked} onClick={() => decide(id, "TU_CHOI")}><X size={15} /> Từ chối</button>
              <button className="primary" disabled={busy || blocked} onClick={() => decide(id, "DA_CHI")}><Check size={15} /> Xác nhận đã chi</button>
            </div>
          </>}
        </li>;
      })}</ul>}
      {!loading && !result?.error && num(data?.total) > 0 && <Pagination currentPage={num(data?.page) || page}
        totalItems={num(data?.total)} pageSize={pageSize} pageSizeOptions={[10, 20, 50]} unit="yêu cầu"
        ariaLabel="Phân trang yêu cầu rút tiền" disabled={busy} onPageChange={setPage}
        onPageSizeChange={size => { setPageSize(size); setPage(1); }} />}
    </div>
  </section>;
}
