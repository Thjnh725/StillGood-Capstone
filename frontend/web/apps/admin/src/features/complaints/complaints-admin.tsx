import { PaginatedList } from "../../../../../packages/shared/paginated-list";
import { useEffect, useMemo, useRef, useState } from "react";
import { Inbox, RefreshCw } from "lucide-react";
import { list, num, raw, request, str, type Raw } from "@stillgood/shared/api";
import { ComplaintDetail } from "./complaint-detail";
import {
  complaintHint,
  complaintTypes,
  isTierOne,
  kindLabel,
  replacementNeedsVerify,
  timeAgo,
} from "./feedback-api";
import { StatusBadge, LoadingState } from "../review-ui";

// Every complaint lands in exactly one group, by whose turn it is, so staff see at a glance what needs them.
const statusOf = (c: Raw) => str(c.trangThai);
type Bucket = "todo" | "waiting" | "doing" | "done";
const bucketOf = (c: Raw): Bucket => {
  const status = statusOf(c);
  if (["RESOLVED", "REJECTED", "CLOSED"].includes(status)) return "done";
  if (
    ["SUBMITTED", "IN_REVIEW", "APPEALED"].includes(status) ||
    replacementNeedsVerify(c) ||
    // A refund is paid out by staff.
    (status === "RESOLVING" && str(c.phuongAnXuLy) === "FULL_REFUND")
  )
    return "todo";
  if (["AWAITING_SELLER", "NEEDS_EVIDENCE"].includes(status) || (isTierOne(c) && status === "RESOLVING"))
    return "waiting";
  return "doing";
};
const FILTERS: { id: string; label: string; match: (c: Raw) => boolean }[] = [
  { id: "all", label: "Tất cả", match: () => true },
  { id: "todo", label: "Cần xử lý", match: (c) => bucketOf(c) === "todo" },
  { id: "waiting", label: "Chờ người mua/bán", match: (c) => bucketOf(c) === "waiting" },
  { id: "doing", label: "Đang giải quyết", match: (c) => bucketOf(c) === "doing" },
  { id: "done", label: "Đã xong", match: (c) => bucketOf(c) === "done" },
];

export function ComplaintsAdmin({ role }: { role: string }) {
  const [rows, setRows] = useState<Raw[]>([]),
    [detail, setDetail] = useState<Raw | null>(null);
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0);
  const [filter, setFilter] = useState("todo");
  const [query, setQuery] = useState("");
  const sequence = useRef({ value: 0 });
  const detailRef = useRef<HTMLDivElement>(null);
  const filterChosen = useRef(false);
  useEffect(() => {
    let active = true;
    request("/api/complaints")
      .then((result) => {
        if (active) {
          const next = list(result);
          setRows(next);
          setError("");
          // First load: if nothing needs staff, show everything instead of an empty list.
          if (!filterChosen.current) {
            filterChosen.current = true;
            if (!next.some((c) => FILTERS[0].match(c)))
              setFilter("all");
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
    };
  }, [version]);
  async function open(id: number) {
    const seq = ++sequence.current.value;
    setError("");
    setDetail(null);
    try {
      const result = raw(await request(`/api/complaints/${id}`));
      if (seq === sequence.current.value) {
        setDetail(result);
        requestAnimationFrame(() => {
          if (window.innerWidth <= 1000)
            detailRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            });
        });
      }
    } catch (e) {
      if (seq === sequence.current.value)
        setError(e instanceof Error ? e.message : "Không tải được khiếu nại.");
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

  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map((f) => [f.id, rows.filter((c) => f.match(c)).length]),
      ) as Record<string, number>,
    [rows],
  );
  const shown = useMemo(() => {
    const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[FILTERS.length - 1];
    const q = query.trim().toLowerCase();
    return rows.filter(
      (c) =>
        active.match(c) &&
        (!q ||
          `${num(c.maKhieuNai)} ${str(c.tieuDe)} ${str(c.tenCuaHang)} ${num(c.maDonHang)}`
            .toLowerCase()
            .includes(q)),
    );
  }, [rows, filter, query]);
  const selectedId = num(raw(detail?.complaint).maKhieuNai);

  return (
    <section>
      <header className="cx-head">
        <div>
          <h2>
            Khiếu nại
            {!loading && rows.length > 0 && (
              <span className="count-pill">{rows.length}</span>
            )}
          </h2>
          <p>
            Hồ sơ chỉ cần bạn phân xử khi người bán không đồng ý hoặc quá hạn phản hồi.
          </p>
        </div>
        <button
          className="secondary"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
          }}
        >
          <RefreshCw size={16} className={loading ? "spin" : undefined} />
          Làm mới
        </button>
      </header>

      <div className="cx-toolbar">
        <div className="cx-filters" role="group" aria-label="Lọc khiếu nại">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className="cx-filter"
              aria-pressed={filter === f.id}
              onClick={() => {
                filterChosen.current = true;
                setFilter(f.id);
              }}
            >
              {f.label} <b>{counts[f.id] ?? 0}</b>
            </button>
          ))}
        </div>
        <input
          className="cx-search"
          type="search"
          placeholder="Tìm theo mã, tiêu đề, cửa hàng…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm khiếu nại"
        />
      </div>

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="panel">
          <LoadingState />
        </div>
      ) : (
        <div className="cx-layout">
          <div className="cx-list">
            {shown.length === 0 ? (
              <div className="cx-empty">
                <Inbox size={28} />
                <p>
                  {rows.length === 0
                    ? "Chưa có khiếu nại nào được gửi."
                    : "Không có khiếu nại phù hợp bộ lọc."}
                </p>
              </div>
            ) : (
              (<PaginatedList items={shown}>{(pageItems) => pageItems.map((c) => {
                const hint = complaintHint(c, role);
                return (
                  <button
                    className={
                      "cx-item" + (selectedId === num(c.maKhieuNai) ? " active" : "")
                    }
                    key={num(c.maKhieuNai)}
                    aria-pressed={selectedId === num(c.maKhieuNai)}
                    onClick={() => open(num(c.maKhieuNai))}
                  >
                    <span className="cx-item-top">
                      <span className="cx-item-title">{str(c.tieuDe) || `Hồ sơ #${num(c.maKhieuNai)}`}</span>
                      <StatusBadge value={str(c.trangThai)} />
                    </span>
                    <span className="cx-item-category">
                      <span className="cx-item-number">#{num(c.maKhieuNai)}</span>
                      <span>{complaintTypes[str(c.loaiKhieuNai)] || kindLabel(c)}</span>
                    </span>
                    <span className="cx-item-store">{str(c.tenCuaHang)}</span>
                    <span className="cx-item-bottom">
                      <span>Đơn #{num(c.maDonHang)}</span>
                      <span>{timeAgo(c.ngayTao)}</span>
                    </span>
                    {hint && <span className="cx-item-hint">{hint}</span>}
                  </button>
                );
              })}</PaginatedList>)
            )}
          </div>
          <div ref={detailRef} className="cx-detail-wrap">
            {detail ? (
              <ComplaintDetail
                key={`${selectedId}-${str(raw(detail.complaint).trangThai)}`}
                detail={detail}
                role={role}
                refresh={refresh}
              />
            ) : (
              <div className="cx-placeholder">
                <Inbox size={32} />
                <b>Chọn một khiếu nại</b>
                <span>Chi tiết và các bước xử lý sẽ hiện ở đây.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
