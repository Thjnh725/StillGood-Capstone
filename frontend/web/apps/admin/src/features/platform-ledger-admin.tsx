import { Pagination } from "../../../../packages/shared/pagination";
import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Wallet, ChevronRight, Check, RefreshCw, Search, TriangleAlert, Undo2, X } from "lucide-react";
import type { ReactNode } from "react";
import { list, num, raw, request, str, type Raw } from "@stillgood/shared/api";
import { LoadingState } from "./review-ui";
import { LedgerDateRange } from "./ledger-date-range";
import "./platform-cashflow.css";

const TYPE_LABEL: Record<string, string> = {
  TAI_TRO_KHUYEN_MAI: "Chi phí khuyến mãi",
  HOA_HONG: "Phí nền tảng",
  PHI_THANH_TOAN: "Phí thanh toán",
  HOAN_TRO_GIA_SAN: "Hoàn lại khuyến mãi",
  HOAN_HOA_HONG: "Hoàn phí nền tảng",
};
const SELLER_TYPE_LABEL: Record<string, string> = {
  TAM_GIU_DOANH_THU: "Doanh thu đơn hàng",
  KHUYEN_MAI_NGUOI_BAN: "Khuyến mãi cửa hàng tài trợ",
  HOA_HONG: "Phí nền tảng",
  PHI_THANH_TOAN: "Phí thanh toán",
  GIAI_PHONG: "Giải phóng số dư",
  TRU_HOAN_TIEN: "Hoàn tiền khiếu nại",
  HOAN_HOA_HONG: "Hoàn phí nền tảng",
  PHI_XU_LY_KHIEU_NAI: "Phí xử lý khiếu nại",
};
const FUNDING_LABEL: Record<string, string> = { SELLER: "Cửa hàng", PLATFORM: "Sàn", SHARED: "Chia sẻ" };
const FEE_PAYER: Record<string, string> = { SELLER: "Người bán", PLATFORM: "Sàn" };

// Whole đồng only, formatted by the locale (20.000 ₫); nothing is computed with floating-point arithmetic here.
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const amountTone = (amount: number) => amount > 0 ? "in" : amount < 0 ? "out" : "cashflow-zero";
const plain = (n: number) => money.format(Math.round(n));
const vnd = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}${plain(Math.abs(n))}`;
const displayNote = (note: string) => note.replace(/hoa hồng/gi, "phí nền tảng").replace(/đảo ngược/gi, "hoàn tác");
// Direction is spelled out in words and an icon, so it never depends on colour alone.
const REVERSALS = new Set(["HOAN_TRO_GIA_SAN", "HOAN_HOA_HONG"]);
function Flow({ type, amount }: { type: string; amount: number }) {
  if (REVERSALS.has(type)) return <span className="badge info"><Undo2 size={12} aria-hidden /> Hoàn tác</span>;
  return amount < 0 ? <span className="badge bad"><ArrowUpRight size={12} aria-hidden /> Tiền ra</span> : <span className="badge ok"><ArrowDownLeft size={12} aria-hidden /> Tiền vào</span>;
}
const when = (iso: string) => {
  const d = new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
  const p = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(d.getTime()) ? "—" : `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// The ten questions an auditor asks about one order. Payment-fee rows appear only when a fee was actually charged:
// today StillGood charges none, and a "0 ₫ payment fee" line would suggest a fee exists.
function summaryRows(sm: Raw): { label: string; value: ReactNode }[] {
  const hasFee = num(sm.phiCongThanhToan) > 0;
  const refunded = sm.coHoanTien === true;
  const rows: { label: string; value: ReactNode }[] = [
    { label: "Khách trả cho hàng", value: <><b>{plain(num(sm.khachTraTienHang))}</b> <span className="small">(+ ship {plain(num(sm.phiVanChuyen))} = {plain(num(sm.khachTraTong))})</span></> },
    { label: "Người bán chịu giảm giá", value: plain(num(sm.sellerChiuGiamGia)) },
    { label: "Sàn chịu giảm giá", value: plain(num(sm.sanChiuGiamGia)) },
    { label: "Phí nền tảng", value: plain(num(sm.hoaHong)) },
  ];
  if (hasFee) {
    rows.push({ label: "Phí thanh toán", value: plain(num(sm.phiCongThanhToan)) });
    rows.push({ label: "Bên chịu phí thanh toán", value: FEE_PAYER[str(sm.ai_chiu_phi_cong)] ?? str(sm.ai_chiu_phi_cong) });
  }
  rows.push(
    { label: "Người bán thực nhận", value: <><b>{plain(num(sm.sellerThucNhan))}</b>{refunded && <span className="small"> → sau hoàn tiền {plain(num(sm.sellerSauHoanTien))}</span>}</> },
    { label: "Có hoàn tiền không", value: refunded ? `Có (${num(sm.soLanHoanTien)} lần thành công)` : "Không" },
    { label: "Có giao dịch hoàn tác", value: sm.coDaoNguoc === true ? "Có" : "Không" },
    { label: "Đối chiếu giao dịch", value: sm.canBang === true ? <span className="badge ok"><Check size={12} /> Cân bằng</span> : <span className="badge bad"><TriangleAlert size={12} /> Lệch {plain(Math.abs(num(sm.chenhLech)))}</span> },
  );
  return rows;
}

interface Filters {
  maDonHang: string;
  loaiBut: string;
  tuNgay: string;
  denNgay: string;
  ma: string;
}
const EMPTY: Filters = { maDonHang: "", loaiBut: "", tuNgay: "", denNgay: "", ma: "" };

function Detail({ id, onClose }: { id: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Raw | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    request(`/api/platform-ledger/${id}`)
      .then((v) => setData(raw(v)))
      .catch((e) => setError(e instanceof Error ? e.message : "Không tải được chi tiết."));
  }, [id]);
  const line = raw(data?.line);
  const order = data?.order ? raw(data.order) : null;
  const rec = data?.reconcile ? raw(data.reconcile) : null;
  const vouchers = list(data?.vouchers);
  const sellerLedger = list(data?.sellerLedger);
  const platformLedger = list(data?.platformLedger);
  const refund = data?.refund ? raw(data.refund) : null;
  const summary = data?.summary ? raw(data.summary) : null;
  const refunds = list(data?.refunds);
  return (
    <dialog ref={ref} className="ledger-dialog cashflow-drawer" aria-labelledby="cashflow-detail-title" onCancel={onClose}>
      <div className="ledger-dialog-head">
        <h3 id="cashflow-detail-title">Chi tiết giao dịch</h3>
        <button className="icon-button" aria-label="Đóng" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {error && <p className="warning" role="alert">{error}</p>}
      {!data && !error && <LoadingState />}
      {data && (
        <div className="ledger-detail">
          <section>
            <p className="small">Mã giao dịch: TXN-{id}</p>
            <h4>{TYPE_LABEL[str(line.loaiBut)] ?? str(line.loaiBut)}</h4>
            <p className={`ledger-amount ${REVERSALS.has(str(line.loaiBut)) ? "cashflow-reversal" : num(line.soTien) < 0 ? "out" : "in"}`}>{vnd(num(line.soTien))}</p>
            <p className="small">{when(str(line.thoiGian))} · {displayNote(str(line.ghiChu))}</p>
            <dl className="ledger-kv cashflow-detail-facts">
              <dt>Biến động</dt><dd><Flow type={str(line.loaiBut)} amount={num(line.soTien)} /></dd>
              {order && <><dt>Đơn hàng</dt><dd>#{num(order.maDonHang)}</dd><dt>Cửa hàng</dt><dd>{str(order.tenCuaHang) || "—"}</dd></>}
              {vouchers.length > 0 && <><dt>Khuyến mãi</dt><dd>{vouchers.map(v => str(v.ma)).filter(Boolean).join(", ")}</dd></>}
            </dl>
          </section>

          {summary && (
            <section>
              <h4>Tóm tắt dòng tiền của đơn #{num(order?.maDonHang)}</h4>
              <dl className="ledger-kv">
                {summaryRows(summary).map((row, i) => (
                  <Fragment key={row.label}>
                    <dt>{i + 1}. {row.label}</dt>
                    <dd>{row.value}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          )}

          {order && (
            <section>
              <h4>Đơn hàng #{num(order.maDonHang)} · {str(order.tenCuaHang)}</h4>
              <dl className="ledger-kv">
                <dt>Tiền hàng (giá niêm yết)</dt><dd>{plain(num(order.tienHang))}</dd>
                <dt>Giảm do cửa hàng tài trợ</dt><dd>−{plain(num(order.giamGiaNguoiBan))}</dd>
                <dt>Giảm do sàn tài trợ</dt><dd>−{plain(num(order.giamGiaSan))}</dd>
                <dt>Khách trả cho hàng</dt><dd><b>{plain(num(order.khachTraTienHang))}</b></dd>
                <dt>Phí vận chuyển</dt><dd>{plain(num(order.phiVanChuyen))}</dd>
                <dt>Thanh toán</dt><dd>{str(order.phuongThucThanhToan)} · {str(order.trangThaiThanhToan)}</dd>
              </dl>
            </section>
          )}

          {vouchers.length > 0 && (
            <section>
              <h4>Khuyến mãi đã áp dụng</h4>
              <ul className="ledger-vouchers">
                {vouchers.map((v) => (
                  <li key={num(v.maKhuyenMai)}>
                    <b>{str(v.ma)}</b>
                    <span className="badge info">Nguồn tài trợ: {FUNDING_LABEL[str(v.nguonTaiTro)] ?? str(v.nguonTaiTro)}</span>
                    <span className="small">
                      cửa hàng chịu {plain(num(v.soTienGiamNguoiBan))} · sàn chịu {plain(num(v.soTienGiamSan))} ({str(v.trangThaiSuDung)})
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {rec && (
            <section>
              <h4>
                Đối chiếu dòng tiền{" "}
                {rec.canBang === true ? (
                  <span className="badge ok"><Check size={12} /> Cân bằng</span>
                ) : (
                  <span className="badge bad"><TriangleAlert size={12} /> Lệch {plain(Math.abs(num(rec.chenhLech)))}</span>
                )}
              </h4>
              <dl className="ledger-kv">
                <dt>Khách trả cho hàng</dt><dd>{plain(num(rec.khachTraTienHang))}</dd>
                <dt>+ Sàn tài trợ</dt><dd>{plain(num(rec.sanTaiTro))}</dd>
                <dt>= Người bán được ghi nhận</dt><dd>{plain(num(rec.sellerDuocGhiNhan))}</dd>
                <dt>+ Phí nền tảng</dt><dd>{plain(num(rec.hoaHong))}</dd>
                {num(rec.phiCongSellerChiu) > 0 && (<><dt>+ Phí thanh toán người bán chịu</dt><dd>{plain(num(rec.phiCongSellerChiu))}</dd></>)}
                {num(rec.phiCongSanChiu) > 0 && (<><dt>Phí thanh toán nền tảng chịu (ngoài đối chiếu)</dt><dd>{plain(num(rec.phiCongSanChiu))}</dd></>)}
                <dt>Vế trái (khách trả + sàn tài trợ)</dt><dd>{plain(num(rec.veTrai))}</dd>
                <dt>Vế phải (người bán + phí nền tảng{num(rec.phiCongSellerChiu) > 0 ? " + phí thanh toán người bán chịu" : ""})</dt><dd>{plain(num(rec.vePhai))}</dd>
                {rec.canBang !== true && <><dt>Chênh lệch (trái − phải)</dt><dd><b>{vnd(num(rec.chenhLech))}</b></dd></>}
              </dl>
            </section>
          )}

          {refunds.length > 0 && (
            <section>
              <h4>Hoàn tiền và hoàn tác của đơn</h4>
              <ul className="ledger-lines">
                {refunds.map((r) => (
                  <li key={num(r.maHoanTien)}>
                    <span>#{num(r.maHoanTien)} · khiếu nại #{num(r.maKhieuNai)} · {str(r.trangThai)} · khách nhận {plain(num(r.soTienHoan))}</span>
                    <span className="small">người bán bị trừ {plain(num(r.nguoiBanBiTru))} · hoàn phí nền tảng {plain(num(r.hoaHongHoanLai))} · hoàn lại khuyến mãi {plain(num(r.sanThuHoiTaiTro))}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {refund && (
            <section>
              <h4>Hoàn tiền #{num(refund.maHoanTien)} · khiếu nại #{num(refund.maKhieuNai)}</h4>
              <p className="small">Khách nhận {plain(num(refund.soTienHoan))} ({num(refund.soLuongHoan)} sản phẩm) · {str(refund.trangThai)}</p>
              <ul className="ledger-lines">
                {list(refund.soCaiNguoiBan).map((x) => (
                  <li key={num(x.maButToan)}><span>{SELLER_TYPE_LABEL[str(x.loaiBut)] ?? str(x.loaiBut)}</span><b className={num(x.soTien) < 0 ? "out" : "in"}>{vnd(num(x.soTien))}</b></li>
                ))}
              </ul>
            </section>
          )}

          {(sellerLedger.length > 0 || platformLedger.length > 0) && (
            <section className="ledger-two">
              <div>
                <h4>Sổ cái người bán</h4>
                <ul className="ledger-lines">
                  {sellerLedger.map((x) => (
                    <li key={num(x.maButToan)}><span>{SELLER_TYPE_LABEL[str(x.loaiBut)] ?? str(x.loaiBut)}</span><b className={num(x.soTien) < 0 ? "out" : "in"}>{vnd(num(x.soTien))}</b></li>
                  ))}
                </ul>
              </div>
              <div>
                <h4>Dòng tiền nền tảng</h4>
                <ul className="ledger-lines">
                  {platformLedger.map((x) => (
                    <li key={num(x.maButToan)} className={num(x.maButToan) === id ? "current" : ""}><span>{TYPE_LABEL[str(x.loaiBut)] ?? str(x.loaiBut)}</span><b className={num(x.soTien) < 0 ? "out" : "in"}>{vnd(num(x.soTien))}</b></li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </div>
      )}
    </dialog>
  );
}

export function PlatformLedgerAdmin() {
  const [form, setForm] = useState<Filters>(EMPTY);
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Raw | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const q = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (applied.maDonHang) q.set("maDonHang", applied.maDonHang);
    if (applied.loaiBut) q.set("loaiBut", applied.loaiBut);
    if (applied.ma) q.set("ma", applied.ma);
    // Whole days, in the viewer's local time: "to" runs until the end of that day.
    if (applied.tuNgay) q.set("tuNgay", new Date(`${applied.tuNgay}T00:00:00`).toISOString());
    if (applied.denNgay) q.set("denNgay", new Date(`${applied.denNgay}T23:59:59`).toISOString());
    request(`/api/platform-ledger?${q}`)
      .then((v) => {
        if (active) {
          setData(raw(v));
          setError("");
        }
      })
      .catch((e) => active && setError(e instanceof Error && !/log máy chủ/i.test(e.message) ? e.message : "Không tải được sổ cái. Vui lòng thử lại."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [applied, page, version]);

  const rows = list(data?.items);
  const summary = raw(data?.summary);
  const total = num(data?.total);
  const pages = Math.max(1, Math.ceil(total / 25));
  // The payment-fee line type is offered only if any such line exists (or is already selected): no fee, no filter for it.
  const showFeeType = form.loaiBut === "PHI_THANH_TOAN" || applied.loaiBut === "PHI_THANH_TOAN" || list(summary.theoLoai).some((t) => str(t.loaiBut) === "PHI_THANH_TOAN");
  const set = (k: keyof Filters, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const totals = list(summary.theoLoai);
  // Presentation of server totals, across the complete filtered result (not this page).
  const incoming = totals.reduce((sum, item) => sum + Math.max(0, num(item.soTien)), 0);
  const outgoing = totals.reduce((sum, item) => sum + Math.min(0, num(item.soTien)), 0);
  return (
    <section className="review-section cashflow-page" aria-busy={loading}>
      <header className="review-head">
        <div><h2><Wallet size={20} aria-hidden /> Dòng tiền nền tảng</h2><p className="small">Theo dõi các khoản thu, chi và hoàn lại phát sinh từ phí nền tảng, khuyến mãi và thanh toán.</p></div>
        <button type="button" className="secondary" disabled={loading} onClick={() => { setLoading(true); setVersion(v => v + 1); }}><RefreshCw size={16} aria-hidden className={loading ? "spin" : undefined} /> Làm mới</button>
      </header>
      {data && <div className="cashflow-overview">
        <div className="cashflow-net"><span>Dòng tiền ròng</span><strong className={amountTone(num(summary.rong))}>{vnd(num(summary.rong))}</strong><div className="cashflow-totals"><div><span>Tổng tiền vào</span><b className={amountTone(incoming)}>{vnd(incoming)}</b></div><div><span>Tổng tiền ra</span><b className={amountTone(outgoing)}>{vnd(outgoing)}</b></div></div></div>
        <div className="cashflow-metrics">
          <div><span>Phí nền tảng</span><b className={amountTone(num(summary.hoaHong))}>{vnd(num(summary.hoaHong))}</b></div>
          <div><span>Chi phí khuyến mãi</span><b className={amountTone(num(summary.taiTroKhuyenMai))}>{vnd(num(summary.taiTroKhuyenMai))}</b></div>
          <div title={`Hoàn lại khuyến mãi: ${vnd(num(summary.thuHoiTaiTro))}; Hoàn phí nền tảng: ${vnd(num(summary.hoanHoaHong))}`}><span>Hoàn lại</span><b className={amountTone(num(summary.thuHoiTaiTro) + num(summary.hoanHoaHong))}>{vnd(num(summary.thuHoiTaiTro) + num(summary.hoanHoaHong))}</b><small>Khuyến mãi và phí nền tảng</small></div>
          <div><span>Phí thanh toán</span><b className={amountTone(num(summary.phiThanhToanSanChiu))}>{vnd(num(summary.phiThanhToanSanChiu))}</b></div>
        </div>
      </div>}
      <form className="cashflow-toolbar" onSubmit={event => {
        event.preventDefault();
        const term = search.trim();
        const orderSearch = /^#?\d+$/.test(term);
        setApplied({ ...form, maDonHang: orderSearch ? term.replace("#", "") : "", ma: orderSearch ? "" : term.toUpperCase() });
        setPage(1); setLoading(true); setVersion(v => v + 1);
      }}>
        <label className="cashflow-search"><Search size={17} aria-hidden /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Mã đơn / mã khuyến mãi..." aria-label="Tìm mã đơn hàng hoặc mã khuyến mãi; dùng # trước mã đơn" /></label>
        <select aria-label="Loại giao dịch" value={form.loaiBut} onChange={event => set("loaiBut", event.target.value)}><option value="">Loại giao dịch: Tất cả</option>{Object.entries(TYPE_LABEL).filter(([key]) => key !== "PHI_THANH_TOAN" || showFeeType).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <LedgerDateRange from={form.tuNgay} to={form.denNgay} onChange={(from, to) => setForm(current => ({ ...current, tuNgay: from, denNgay: to }))} />
        <button type="submit" className="primary" disabled={loading}>Lọc</button><button type="button" className="cashflow-clear" onClick={() => { setSearch(""); setForm(EMPTY); setApplied(EMPTY); setPage(1); setLoading(true); setVersion(v => v + 1); }}>Xóa bộ lọc</button>
      </form>
      {error && <p className="warning" role="alert">{error}</p>}
      {loading && !data ? <div className="panel"><LoadingState /></div> : !rows.length ? <div className="cashflow-empty">Không có giao dịch nào khớp bộ lọc.</div> : <div className="cashflow-transactions">
        <div className="table-wrap"><table className="ledger-table cashflow-table"><caption className="sr-only">Giao dịch dòng tiền nền tảng</caption><thead><tr>{["Thời gian", "Giao dịch", "Đơn hàng", "Cửa hàng", "Mã khuyến mãi", "Biến động"].map(label => <th scope="col" key={label}>{label}</th>)}<th scope="col" className="num">Số tiền</th><th scope="col"><span className="sr-only">Mở chi tiết</span></th></tr></thead>
          <tbody>{rows.map(row => {
            const id = num(row.maButToan); const type = str(row.loaiBut);
            const description = row.maHoanTien != null ? `Hoàn tiền #${num(row.maHoanTien)}` : row.maDonHang != null ? `Thanh toán đơn #${num(row.maDonHang)}` : "Giao dịch nền tảng";
            return <tr key={id} onClick={() => setOpenId(id)}>
              <td data-label="Thời gian">{when(str(row.thoiGian))}</td>
              <td data-label="Giao dịch"><b>{TYPE_LABEL[type] ?? type}</b><small>{description}</small></td>
              <td data-label="Đơn hàng">{row.maDonHang != null ? `#${num(row.maDonHang)}` : "—"}</td>
              <td data-label="Cửa hàng">{str(row.tenCuaHang) || "—"}</td>
              <td data-label="Mã khuyến mãi">{Array.isArray(row.vouchers) && row.vouchers.length ? row.vouchers.map(String).join(", ") : "—"}</td>
              <td data-label="Biến động"><Flow type={type} amount={num(row.soTien)} /></td>
              <td data-label="Số tiền" className={`num ${amountTone(num(row.soTien))}`}><b>{vnd(num(row.soTien))}</b></td>
              <td><button type="button" className="cashflow-row-open" aria-label={`Chi tiết giao dịch TXN-${id}`} onClick={event => { event.stopPropagation(); setOpenId(id); }}><ChevronRight size={17} aria-hidden /></button></td>
            </tr>;
          })}</tbody></table></div>
        <Pagination currentPage={page} totalItems={total} pageSize={25} disabled={loading} onPageChange={(next) => { setLoading(true); setPage(next); }} unit="giao dịch" />
      </div>}
      {openId != null && <Detail key={openId} id={openId} onClose={() => setOpenId(null)} />}
    </section>
  );
}
