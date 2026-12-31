"use client";
import { Pagination } from "../../packages/shared/pagination";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Inbox,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  XCircle,
} from "lucide-react";
import { label, list, num, raw, request, str, type Raw } from "../../lib/api";
import { ListSkeleton } from "../../components/ui/skeleton";
import { ComplaintDetail } from "./complaint-detail";
import { OPEN_COMPLAINT_EVENT, takeFocusedComplaint } from "./complaint-focus";
import {
  complaintHint,
  complaintTypes,
  isTierOne,
  kindLabel,
  timeAgo,
} from "./feedback-api";

function toneOf(status: string): "done" | "open" | "warn" | "bad" {
  if (["RESOLVED", "CLOSED", "ACCEPTED"].includes(status)) return "done";
  if (["REJECTED", "APPEALED"].includes(status)) return "bad";
  if (["NEEDS_EVIDENCE", "SUBMITTED"].includes(status)) return "warn";
  return "open";
}

const COMPLAINTS_PER_PAGE = 10;

export function ComplaintsPanel({ role }: { role: string }) {
  const [rows, setRows] = useState<Raw[]>([]);
  const [detail, setDetail] = useState<Raw | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [version, setVersion] = useState(0);
  const [tab, setTab] = useState<"all" | "active" | "closed" | "todo">("all");
  const [filterText, setFilterText] = useState("");
  const [page, setPage] = useState(1);
  const sequence = useRef({ value: 0 });
  const topRef = useRef<HTMLDivElement>(null);

  const openedId = detail ? num(raw(detail.complaint).maKhieuNai) : 0;

  useEffect(() => {
    if (openedId) {
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [openedId]);

  useEffect(() => {
    let active = true;
    const pending = sequence.current;
    request("/api/complaints")
      .then((result) => {
        if (active) {
          const next = list(result);
          setRows(next);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Không tải được danh sách.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      pending.value++;
    };
  }, [version, role]);

  async function open(id: number) {
    const seq = ++sequence.current.value;
    setError("");
    setOpening(true);
    try {
      const result = raw(await request(`/api/complaints/${id}`));
      if (seq === sequence.current.value) setDetail(result);
    } catch (e) {
      if (seq === sequence.current.value) {
        setError(e instanceof Error ? e.message : "Không tải được khiếu nại.");
      }
    } finally {
      if (seq === sequence.current.value) setOpening(false);
    }
  }

  async function refresh() {
    const id = num(raw(detail?.complaint).maKhieuNai);
    if (!id) return;
    const result = raw(await request(`/api/complaints/${id}`));
    setDetail((current) =>
      num(raw(current?.complaint).maKhieuNai) === id ? result : current,
    );
    setVersion((v) => v + 1);
  }

  // A notification or an order page can ask for a specific complaint to be opened.
  useEffect(() => {
    const openRequested = () => {
      const wanted = takeFocusedComplaint();
      if (wanted) void open(wanted);
    };
    openRequested();
    window.addEventListener(OPEN_COMPLAINT_EVENT, openRequested);
    return () => window.removeEventListener(OPEN_COMPLAINT_EVENT, openRequested);
  }, []);

  const todoRows = useMemo(() => rows.filter((c) => Boolean(complaintHint(c, role))), [rows, role]);
  const activeRows = useMemo(
    () => rows.filter((c) => !["RESOLVED", "CLOSED", "REJECTED"].includes(str(c.trangThai))),
    [rows],
  );
  const closedRows = useMemo(
    () => rows.filter((c) => ["RESOLVED", "CLOSED", "REJECTED"].includes(str(c.trangThai))),
    [rows],
  );

  const shownRows = useMemo(() => {
    let base = rows;
    if (tab === "todo") base = todoRows;
    else if (tab === "active") base = activeRows;
    else if (tab === "closed") base = closedRows;

    const term = filterText.trim().toLowerCase();
    if (!term) return base;

    return base.filter((c) => {
      const id = String(num(c.maKhieuNai));
      const orderId = String(num(c.maDonHang));
      const title = str(c.tieuDe).toLowerCase();
      const storeName = str(c.tenCuaHang).toLowerCase();
      const type = (complaintTypes[str(c.loaiKhieuNai)] || "").toLowerCase();
      return (
        id.includes(term) ||
        orderId.includes(term) ||
        title.includes(term) ||
        storeName.includes(term) ||
        type.includes(term)
      );
    });
  }, [rows, tab, todoRows, activeRows, closedRows, filterText]);

  const total = shownRows.length;
  const totalPages = Math.max(1, Math.ceil(total / COMPLAINTS_PER_PAGE));
  const currentPage = Math.min(totalPages, Math.max(1, page));
  const startIdx = (currentPage - 1) * COMPLAINTS_PER_PAGE;
  const pagedRows = shownRows.slice(startIdx, startIdx + COMPLAINTS_PER_PAGE);

  function changePage(nextPage: number) {
    setPage(nextPage);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (detail) {
    return (
      <div ref={topRef} className="sc-detail" style={{ scrollMarginTop: 88 }}>
        <div className="sc-detail-topbar">
          <button
            type="button"
            className="sc-back-btn"
            onClick={() => {
              sequence.current.value++;
              setDetail(null);
            }}
          >
            <ArrowLeft size={16} />
            <span>Quay lại danh sách khiếu nại</span>
          </button>
          <span className="sc-detail-id">Hồ sơ #{openedId}</span>
        </div>
        <ComplaintDetail
          key={`${num(raw(detail.complaint).maKhieuNai)}-${str(raw(detail.complaint).trangThai)}`}
          detail={detail}
          role={role}
          refresh={refresh}
        />
      </div>
    );
  }

  return (
    <section className="sc-panel" ref={topRef}>
      <div className="sc-head">
        <div className="sc-head-left">
          <div className="sc-head-icon">
            <ShieldAlert size={20} />
          </div>
          <div>
            <h2>
              {role === "Buyer"
                ? "Yêu cầu đổi/hoàn và khiếu nại của bạn"
                : "Yêu cầu đổi/hoàn và khiếu nại"}
            </h2>
            <p>
              Gửi yêu cầu đổi/hoàn từ chi tiết đơn hàng đã hoàn thành. Nếu người bán không đồng ý hoặc không phản hồi, yêu cầu sẽ trở thành khiếu nại để ban quản trị xử lý.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="sc-refresh"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
            setPage(1);
          }}
          aria-label="Làm mới danh sách"
          title="Làm mới danh sách"
        >
          <RefreshCw size={15} className={loading ? "spin" : undefined} />
          <span>Làm mới</span>
        </button>
      </div>

      <div className="sc-controls">
        <div className="sc-tabs" role="tablist" aria-label="Lọc danh sách khiếu nại">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "all"}
            onClick={() => {
              setTab("all");
              setPage(1);
            }}
          >
            Tất cả <span>{rows.length}</span>
          </button>
          {todoRows.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "todo"}
              onClick={() => {
                setTab("todo");
                setPage(1);
              }}
            >
              Cần chú ý <span>{todoRows.length}</span>
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === "active"}
            onClick={() => {
              setTab("active");
              setPage(1);
            }}
          >
            Đang xử lý <span>{activeRows.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "closed"}
            onClick={() => {
              setTab("closed");
              setPage(1);
            }}
          >
            Đã xong <span>{closedRows.length}</span>
          </button>
        </div>

        {rows.length > 3 && (
          <div className="sc-search-wrap">
            <Search size={14} />
            <input
              type="text"
              className="sc-search-input"
              placeholder="Tìm theo mã, đơn, tên..."
              value={filterText}
              onChange={(e) => {
                setFilterText(e.target.value);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>

      {error && (
        <p className="warning" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </p>
      )}

      {loading ? (
        <ListSkeleton rows={3} label="Đang tải danh sách yêu cầu…" />
      ) : shownRows.length === 0 ? (
        <div className="sc-empty">
          <Inbox size={36} />
          <h4>
            {filterText
              ? "Không tìm thấy yêu cầu phù hợp"
              : rows.length === 0
                ? "Chưa có yêu cầu đổi/hoàn hay khiếu nại nào"
                : "Không có yêu cầu trong mục này"}
          </h4>
          <p>
            {filterText
              ? "Bạn hãy thử tìm bằng từ khóa hoặc mã đơn hàng khác."
              : rows.length === 0
                ? "Khi có vấn đề với đơn hàng đã hoàn thành, bạn có thể gửi yêu cầu đổi trả hoặc hoàn tiền trực tiếp từ trang đơn hàng."
                : "Bạn có thể chuyển sang các tab khác để xem toàn bộ lịch sử."}
          </p>
        </div>
      ) : (
        <>
          <ul className="sc-list">
            {pagedRows.map((c) => {
              const id = num(c.maKhieuNai);
              const status = str(c.trangThai);
              const hint = complaintHint(c, role);
              const kind = kindLabel(c);
              const isT1 = isTierOne(c);
              const pillClass = c.laNgoaiLe === true ? "exception" : isT1 ? "tier1" : "tier2";
              const orderId = num(c.maDonHang);
              const storeName = str(c.tenCuaHang);
              const cType = complaintTypes[str(c.loaiKhieuNai)] || str(c.loaiKhieuNai);

              return (
                <li key={id}>
                  <button
                    type="button"
                    className="sc-card-item"
                    disabled={opening}
                    onClick={() => open(id)}
                  >
                    <div className="sc-row-main">
                      <div className="sc-row-header">
                        <span className={`sc-kind-pill ${pillClass}`}>{kind}</span>
                        <span className="sc-id">#{id}</span>
                        {orderId > 0 && (
                          <span className="sc-meta-tag">
                            <Package size={13} />
                            <span>Đơn #{orderId}</span>
                          </span>
                        )}
                        {storeName && (
                          <span className="sc-meta-tag">
                            <Store size={13} />
                            <span>{storeName}</span>
                          </span>
                        )}
                      </div>

                      <div className="sc-row-title">
                        {str(c.tieuDe) || `Yêu cầu hỗ trợ #${id}`}
                      </div>

                      <div className="sc-row-footer">
                        {cType && <span className="sc-type-tag">{cType}</span>}
                        {timeAgo(c.ngayTao) && (
                          <span className="sc-time-tag">
                            <Clock size={12} />
                            <span>{timeAgo(c.ngayTao)}</span>
                          </span>
                        )}
                        {hint && (
                          <span className="sc-hint">
                            <AlertCircle size={13} />
                            <span>{hint}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="sc-row-action">
                      <span className={`sc-status ${toneOf(status)}`}>
                        {["RESOLVED", "CLOSED", "ACCEPTED"].includes(status) && (
                          <CheckCircle2 size={13} />
                        )}
                        {["REJECTED"].includes(status) && <XCircle size={13} />}
                        {["NEEDS_EVIDENCE", "SUBMITTED"].includes(status) && (
                          <AlertCircle size={13} />
                        )}
                        <span>{label[status] || status}</span>
                      </span>
                      <ChevronRight className="sc-chevron" size={18} aria-hidden="true" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          {!loading && total > 0 && (
            <Pagination currentPage={currentPage} totalItems={total} pageSize={COMPLAINTS_PER_PAGE} onPageChange={changePage} unit="khiếu nại" />
          )}
        </>
      )}
    </section>
  );
}
