"use client";
import { PaginatedList } from "../../../../../packages/shared/paginated-list";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Inbox,
  RefreshCw,
  Search,
  ClipboardList,
  Clock3,
  CircleCheck,
} from "lucide-react";
import {
  label,
  list,
  num,
  raw,
  request,
  str,
  formatApiDate,
  type Raw,
} from "../../lib/api";
import { ComplaintDetail } from "./complaint-detail";
import { OPEN_COMPLAINT_EVENT, takeFocusedComplaint } from "./complaint-focus";
import { complaintHint, complaintTypes, timeAgo } from "./feedback-api";
import "./seller-requests.css";

// One quiet colour per status family, so the list reads at a glance without a wall of pills.
const toneOf = (status: string) =>
  ["RESOLVED", "CLOSED", "ACCEPTED"].includes(status)
    ? "done"
    : ["REJECTED", "APPEALED"].includes(status)
      ? "bad"
      : "open";

export function ComplaintsPanel({ role }: { role: string }) {
  const [rows, setRows] = useState<Raw[]>([]),
    [detail, setDetail] = useState<Raw | null>(null);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [opening, setOpening] = useState(false),
    [version, setVersion] = useState(0);
  const [tab, setTab] = useState<"todo" | "all">("todo");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState("newest");
  const tabChosen = useRef(false);
  const sequence = useRef({ value: 0 });
  const topRef = useRef<HTMLDivElement>(null);
  // The detail replaces the list: start reading it from the top.
  const openedId = detail ? num(raw(detail.complaint).maKhieuNai) : 0;
  useEffect(() => {
    if (openedId)
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
          // First load: when nothing needs the user, show everything instead of an empty tab.
          if (!tabChosen.current) {
            tabChosen.current = true;
            if (!next.some((c) => complaintHint(c, role))) setTab("all");
          }
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Không tải được danh sách.",
          );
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
      if (seq === sequence.current.value)
        setError(e instanceof Error ? e.message : "Không tải được khiếu nại.");
    } finally {
      if (seq === sequence.current.value) setOpening(false);
    }
  }
  async function refresh() {
    const id = num(raw(detail?.complaint).maKhieuNai);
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
    return () =>
      window.removeEventListener(OPEN_COMPLAINT_EVENT, openRequested);
  }, []);

  const todo = useMemo(
    () => rows.filter((c) => complaintHint(c, role)),
    [rows, role],
  );
  const closed = rows.filter((row) =>
    ["CLOSED", "RESOLVED", "REJECTED"].includes(str(row.trangThai)),
  ).length;
  const statuses = Array.from(
    new Set(rows.map((row) => str(row.trangThai))),
  ).filter(Boolean);
  const term = query.trim().toLocaleLowerCase("vi");
  const shown = (tab === "todo" ? todo : rows)
    .filter(
      (row) =>
        (!statusFilter || str(row.trangThai) === statusFilter) &&
        `${str(row.tieuDe)} ${num(row.maKhieuNai)} ${num(row.maDonHang)} ${complaintTypes[str(row.loaiKhieuNai)] || ""}`
          .toLocaleLowerCase("vi")
          .includes(term),
    )
    .sort((a, b) =>
      sort === "oldest"
        ? num(a.maKhieuNai) - num(b.maKhieuNai)
        : num(b.maKhieuNai) - num(a.maKhieuNai),
    );

  if (detail) {
    return (
      <div ref={topRef} className="sc-detail" style={{ scrollMarginTop: 88 }}>
        <button
          type="button"
          className="sc-back"
          onClick={() => {
            sequence.current.value++;
            setDetail(null);
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Danh sách yêu cầu
        </button>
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
    <section className="panel sc-panel seller-requests" ref={topRef}>
      <div className="sc-head">
        <div>
          <span className="sr-eyebrow">CHĂM SÓC KHÁCH HÀNG</span>
          <h2>
            {role === "Buyer"
              ? "Yêu cầu đổi trả của bạn"
              : "Đổi trả & khiếu nại"}
          </h2>
          <p>Theo dõi yêu cầu từ người mua và phản hồi trong thời hạn xử lý.</p>
        </div>
        <button
          type="button"
          className="sc-refresh"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
          }}
          aria-label="Làm mới danh sách"
          title="Làm mới danh sách"
        >
          <RefreshCw
            size={16}
            className={loading ? "spin" : undefined}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="sr-summary" aria-label="Tổng quan yêu cầu">
        <div className="sr-stat">
          <span className="sr-stat-icon">
            <ClipboardList size={20} aria-hidden />
          </span>
          <div>
            <span>Tổng yêu cầu</span>
            <strong>{loading ? "—" : rows.length}</strong>
          </div>
        </div>
        <div className="sr-stat attention">
          <span className="sr-stat-icon">
            <Clock3 size={20} aria-hidden />
          </span>
          <div>
            <span>Cần bạn phản hồi</span>
            <strong>{loading ? "—" : todo.length}</strong>
          </div>
        </div>
        <div className="sr-stat complete">
          <span className="sr-stat-icon">
            <CircleCheck size={20} aria-hidden />
          </span>
          <div>
            <span>Đã kết thúc</span>
            <strong>{loading ? "—" : closed}</strong>
          </div>
        </div>
      </div>

      <div className="sc-tabs" role="tablist" aria-label="Lọc yêu cầu">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "todo"}
          onClick={() => {
            tabChosen.current = true;
            setTab("todo");
          }}
        >
          Cần xử lý <span>{todo.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          onClick={() => {
            tabChosen.current = true;
            setTab("all");
          }}
        >
          Tất cả <span>{rows.length}</span>
        </button>
      </div>

      <div className="sr-toolbar">
        <label className="sr-search">
          <Search size={18} aria-hidden />
          <input
            type="search"
            aria-label="Tìm yêu cầu"
            placeholder="Tìm tiêu đề, mã yêu cầu hoặc mã đơn hàng…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="sr-filter">
          <span>Trạng thái</span>
          <select
            aria-label="Lọc trạng thái yêu cầu"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {label[status] || status}
              </option>
            ))}
          </select>
        </label>
        <label className="sr-filter">
          <span>Sắp xếp</span>
          <select
            aria-label="Sắp xếp yêu cầu"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
          </select>
        </label>
      </div>
      {!loading && (
        <div className="sr-results">
          <span>
            <b>{shown.length}</b> yêu cầu
            {tab === "todo" ? " cần xử lý" : " trong danh sách"}
          </span>
          {(query || statusFilter) && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setStatusFilter("");
              }}
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="sc-empty">Đang tải…</p>
      ) : shown.length === 0 ? (
        <div className="sc-empty">
          <Inbox size={28} aria-hidden="true" />
          <p>
            {rows.length === 0
              ? "Chưa có yêu cầu đổi/hoàn hay khiếu nại nào."
              : query || statusFilter
                ? "Không tìm thấy yêu cầu phù hợp. Hãy thử từ khóa hoặc trạng thái khác."
                : "Không có yêu cầu nào cần bạn xử lý."}
          </p>
        </div>
      ) : (
        <ul className="sc-list">
          {
            <PaginatedList
              items={shown}
              list
              label="yêu cầu"
              resetKey={`${tab}:${query}:${statusFilter}:${sort}`}
            >
              {(pageItems) =>
                pageItems.map((c) => {
                  const id = num(c.maKhieuNai);
                  const status = str(c.trangThai);
                  const hint = complaintHint(c, role);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        className="sc-row"
                        disabled={opening}
                        onClick={() => open(id)}
                      >
                        <span
                          className={`sr-request-icon ${hint ? "attention" : ""}`}
                          aria-hidden
                        >
                          {hint ? (
                            <Clock3 size={20} />
                          ) : (
                            <ClipboardList size={20} />
                          )}
                        </span>
                        <span className="sc-row-main">
                          <span className="sr-request-code">
                            YÊU CẦU #{id}
                            <span>
                              {complaintTypes[str(c.loaiKhieuNai)] ||
                                "Yêu cầu hỗ trợ"}
                            </span>
                          </span>
                          <span className="sc-row-title">
                            {str(c.tieuDe) || `Yêu cầu #${id}`}
                          </span>
                          <span className="sc-row-meta">
                            {num(c.maDonHang)
                              ? `Đơn hàng #${num(c.maDonHang)}`
                              : "Chưa có mã đơn hàng"}
                            {str(c.ngayTao)
                              ? ` · ${formatApiDate(c.ngayTao)}`
                              : ""}
                            {timeAgo(c.ngayTao)
                              ? ` · ${timeAgo(c.ngayTao)}`
                              : ""}
                          </span>
                          {hint && <span className="sc-hint">{hint}</span>}
                        </span>
                        <span className="sr-row-end">
                          <span className={`sc-status ${toneOf(status)}`}>
                            {label[status] || status}
                          </span>
                          <span className="sr-view">
                            Xem chi tiết{" "}
                            <ChevronRight size={16} aria-hidden="true" />
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })
              }
            </PaginatedList>
          }
        </ul>
      )}
    </section>
  );
}
