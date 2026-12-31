import { Pagination } from "../../../../packages/shared/pagination";
import { request } from "@stillgood/shared/api";
import { ValidatedForm } from "../components/validated-form";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store,
  Unlock,
} from "lucide-react";
import {
  list,
  num,
  raw,
  send,
  str,
  type Raw,
  formatApiDateTime,
} from "@stillgood/shared/api";
import { LoadingState } from "./review-ui";
import "./violations-admin.css";

const levelLabel: Record<number, string> = {
  0: "Bình thường",
  1: "Cảnh báo",
  3: "Tạm khóa",
  4: "Khóa vĩnh viễn",
};

const levelTone: Record<number, string> = {
  0: "ok",
  1: "pending",
  3: "bad",
  4: "bad",
};

type TabType = "ALL" | "NOT_SANCTIONED" | "SANCTIONED" | "NEEDS_ACTION";

export function ViolationsAdmin() {
  const [rows, setRows] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);

  // Filter & Search states
  const [tab, setTab] = useState<TabType>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState("ALL");

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    let active = true;
    setLoading(true);
    request("/api/admin/violations")
      .then((result) => {
        if (active) {
          setRows(list(result));
          setError("");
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

  // Statistics counts for tabs & KPI cards
  const counts = useMemo(() => {
    let sanctioned = 0;
    let notSanctioned = 0;
    let needsAction = 0;

    for (const r of rows) {
      const mucHienTai = num(r.mucHienTai);
      const mucDeXuat = num(r.mucDeXuat);
      const locked = str(r.trangThaiHoatDong) === "INACTIVE";
      const isSanctioned = mucHienTai > 0 || locked;
      const isNeedsAction =
        mucDeXuat > mucHienTai;

      if (isSanctioned) {
        sanctioned++;
      } else {
        notSanctioned++;
      }

      if (isNeedsAction) {
        needsAction++;
      }
    }

    return {
      ALL: rows.length,
      NOT_SANCTIONED: notSanctioned,
      SANCTIONED: sanctioned,
      NEEDS_ACTION: needsAction,
    };
  }, [rows]);

  // Filtered rows based on Tab, Level, Search Query
  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const id = num(r.maCuaHang);
      const ten = str(r.tenCuaHang).toLowerCase();
      const mucHienTai = num(r.mucHienTai);
      const mucDeXuat = num(r.mucDeXuat);
      const locked = str(r.trangThaiHoatDong) === "INACTIVE";
      const isSanctioned = mucHienTai > 0 || locked;
      const isNeedsAction =
        mucDeXuat > mucHienTai;

      // 1. Tab filter (Phân chia danh mục)
      if (tab === "SANCTIONED" && !isSanctioned) return false;
      if (tab === "NOT_SANCTIONED" && isSanctioned) return false;
      if (tab === "NEEDS_ACTION" && !isNeedsAction) return false;

      // 2. Specific Level filter
      if (levelFilter !== "ALL" && mucHienTai !== Number(levelFilter)) {
        return false;
      }

      // 3. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = ten.includes(q);
        const matchId = String(id).includes(q);
        if (!matchName && !matchId) return false;
      }

      return true;
    });
  }, [rows, tab, levelFilter, searchQuery]);

  // Reset to first page when filtering or changing page size
  useEffect(() => {
    setCurrentPage(1);
  }, [tab, levelFilter, searchQuery, pageSize]);

  const totalItems = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedRows = useMemo(() => {
    const start = (validCurrentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, validCurrentPage, pageSize]);

  async function apply(event: FormEvent<HTMLFormElement>, maCuaHang: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await send(`/api/admin/violations/${maCuaHang}`, "PATCH", {
        mucViPham: Number(form.get("mucViPham")),
        soNgayKhoa: form.get("soNgayKhoa")
          ? Number(form.get("soNgayKhoa"))
          : null,
        lyDo: str(form.get("lyDo")) || null,
      });
      setEditing(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không áp dụng được chế tài.");
    } finally {
      setBusy(false);
    }
  }

  async function unlock(maCuaHang: number) {
    setBusy(true);
    setError("");
    try {
      await send(`/api/admin/violations/${maCuaHang}/unlock`, "POST", {});
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở khóa được.");
    } finally {
      setBusy(false);
    }
  }

  const TABS: Array<{
    id: TabType;
    label: string;
    icon: typeof Store;
    countKey: keyof typeof counts;
    badgeClass?: string;
  }> = [
    { id: "ALL", label: "Tất cả", icon: Store, countKey: "ALL" },
    {
      id: "NOT_SANCTIONED",
      label: "Chưa bị chế tài",
      icon: ShieldCheck,
      countKey: "NOT_SANCTIONED",
    },
    {
      id: "SANCTIONED",
      label: "Đang bị chế tài",
      icon: Lock,
      countKey: "SANCTIONED",
      badgeClass: counts.SANCTIONED > 0 ? "badge-danger" : undefined,
    },
    {
      id: "NEEDS_ACTION",
      label: "Cần xử lý",
      icon: AlertTriangle,
      countKey: "NEEDS_ACTION",
      badgeClass: counts.NEEDS_ACTION > 0 ? "badge-warning" : undefined,
    },
  ];

  return (
    <section className="review-section violation-section">
      <header className="review-head">
        <div>
          <h2>
            <ShieldAlert size={22} /> Vi phạm &amp; chế tài
          </h2>
          <p
            className="small"
            style={{ margin: "4px 0 0 0", color: "var(--text-muted)" }}
          >
            Theo dõi tỷ lệ vi phạm, khiếu nại và quản lý chế tài các cửa hàng
            trên sàn
          </p>
        </div>
        <button
          className="secondary"
          disabled={loading}
          onClick={() => setVersion((v) => v + 1)}
        >
          <RefreshCw size={16} className={loading ? "spin" : undefined} />
          Làm mới
        </button>
      </header>

      {/* KPI Cards: Phân chia nhanh & Thống kê */}
      <div className="violation-kpi-grid">
        <div
          className={`violation-kpi-card ${tab === "ALL" ? "active" : ""}`}
          onClick={() => setTab("ALL")}
          title="Xem tất cả cửa hàng"
        >
          <div className="violation-kpi-title">
            <span>Tổng cửa hàng</span>
            <Store size={16} />
          </div>
          <b className="violation-kpi-value text-brand">{counts.ALL}</b>
          <span className="violation-kpi-sub">Đã phê duyệt trên sàn</span>
        </div>

        <div
          className={`violation-kpi-card ${tab === "NOT_SANCTIONED" ? "active" : ""}`}
          onClick={() => setTab("NOT_SANCTIONED")}
          title="Xem cửa hàng chưa bị chế tài"
        >
          <div className="violation-kpi-title">
            <span>Chưa bị chế tài</span>
            <ShieldCheck size={16} />
          </div>
          <b className="violation-kpi-value text-success">
            {counts.NOT_SANCTIONED}
          </b>
          <span className="violation-kpi-sub">
            Mức 0 — Hoạt động bình thường
          </span>
        </div>

        <div
          className={`violation-kpi-card ${tab === "SANCTIONED" ? "active" : ""}`}
          onClick={() => setTab("SANCTIONED")}
          title="Xem cửa hàng đang bị chế tài"
        >
          <div className="violation-kpi-title">
            <span>Đang bị chế tài</span>
            <Lock size={16} />
          </div>
          <b className="violation-kpi-value text-danger">{counts.SANCTIONED}</b>
          <span className="violation-kpi-sub">
            Cảnh báo / Tạm khóa / Khóa vĩnh viễn
          </span>
        </div>

        <div
          className={`violation-kpi-card ${tab === "NEEDS_ACTION" ? "active" : ""}`}
          onClick={() => setTab("NEEDS_ACTION")}
          title="Xem cửa hàng có đề xuất xử lý mới"
        >
          <div className="violation-kpi-title">
            <span>Cần xem xét xử lý</span>
            <AlertTriangle size={16} />
          </div>
          <b className="violation-kpi-value text-warning">
            {counts.NEEDS_ACTION}
          </b>
          <span className="violation-kpi-sub">
            Có đề xuất tăng mức do vi phạm
          </span>
        </div>
      </div>

      {/* Toolbar: Tabs phân loại & Tìm kiếm / Lọc */}
      <div className="violation-toolbar">
        <div
          className="violation-tabs"
          role="tablist"
          aria-label="Phân loại cửa hàng theo vi phạm"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const count = counts[t.countKey];
            const isSelected = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`violation-tab-btn ${isSelected ? "active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{t.label}</span>
                <span
                  className={`violation-tab-badge ${
                    t.badgeClass && !isSelected ? t.badgeClass : ""
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="violation-controls">
          <div className="violation-search-wrapper">
            <Search
              size={15}
              className="violation-search-icon"
              aria-hidden="true"
            />
            <input
              type="text"
              className="violation-search-input"
              placeholder="Tìm theo tên hoặc mã shop…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Tìm kiếm cửa hàng"
            />
          </div>

          <select
            className="violation-level-select"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Lọc theo mức chế tài"
          >
            <option value="ALL">Tất cả mức</option>
            <option value="0">Mức 0 — Bình thường</option>
            <option value="1">Mức 1 — Cảnh báo</option>
            <option value="3">Mức 3 — Tạm khóa</option>
            <option value="4">Mức 4 — Khóa vĩnh viễn</option>
          </select>
        </div>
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
      ) : filteredRows.length === 0 ? (
        <div className="panel violation-empty-panel">
          <div className="violation-empty-icon" aria-hidden="true">
            {tab === "SANCTIONED" ? (
              <ShieldCheck size={28} />
            ) : tab === "NEEDS_ACTION" ? (
              <ShieldCheck size={28} />
            ) : (
              <Search size={28} />
            )}
          </div>
          <h3 className="violation-empty-title">Không tìm thấy cửa hàng nào</h3>
          <p className="violation-empty-desc">
            {tab === "SANCTIONED"
              ? "Hiện tại không có cửa hàng nào đang chịu chế tài hoặc bị khóa."
              : tab === "NEEDS_ACTION"
                ? "Tuyệt vời! Toàn bộ cửa hàng đều an toàn, không có đề xuất vi phạm mới cần xử lý."
                : tab === "NOT_SANCTIONED"
                  ? "Không có cửa hàng nào thuộc mục Chưa bị chế tài."
                  : "Không tìm thấy kết quả nào phù hợp với từ khóa tìm kiếm hoặc mức đã lọc."}
          </p>
        </div>
      ) : (
        <ul className="carrier-list">
          {paginatedRows.map((r) => {
            const id = num(r.maCuaHang);
            const mucDeXuat = num(r.mucDeXuat);
            const mucHienTai = num(r.mucHienTai);
            const locked = str(r.trangThaiHoatDong) === "INACTIVE";
            const isSanctioned = mucHienTai > 0 || locked;
            const isNeedsAction =
              mucDeXuat > mucHienTai;

            return (
              <li className="panel carrier-row-panel" key={id}>
                {editing === id ? (
                  <ValidatedForm
                    className="carrier-form"
                    onSubmit={(e) => apply(e, id)}
                  >
                    <label className="field">
                      Mức chế tài
                      <select name="mucViPham" defaultValue={mucDeXuat}>
                        {[0, 1, 3, 4].map((lv) => (
                          <option key={lv} value={lv}>
                            {lv} — {levelLabel[lv]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Số ngày khóa (mức 3, mặc định {num(r.soNgayKhoaDeXuat) || 7})
                      <input
                        name="soNgayKhoa"
                        defaultValue={num(r.soNgayKhoaDeXuat) || 7}
                        type="number"
                        min={1}
                        max={365}
                      />
                    </label>
                    <label className="field" style={{ gridColumn: "1 / -1" }}>
                      Lý do
                      <textarea name="lyDo" maxLength={500} />
                    </label>
                    <div className="actions">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setEditing(null)}
                      >
                        Hủy
                      </button>
                      <button className="primary" disabled={busy}>
                        {busy ? "Đang lưu…" : "Áp dụng"}
                      </button>
                    </div>
                  </ValidatedForm>
                ) : (
                  <div className="carrier-row">
                    <span className="carrier-row-icon" aria-hidden="true">
                      {locked ? (
                        <Lock size={18} style={{ color: "#dc2626" }} />
                      ) : isSanctioned ? (
                        <ShieldAlert size={18} style={{ color: "#d97706" }} />
                      ) : (
                        <ShieldCheck size={18} style={{ color: "#16a34a" }} />
                      )}
                    </span>
                    <div className="carrier-row-info">
                      <b>
                        {str(r.tenCuaHang) || `Cửa hàng #${id}`}{" "}
                        {/* Status Category Pill */}
                        {isSanctioned ? (
                          <span className="violation-status-pill sanctioned">
                            <Lock size={11} /> Đã bị chế tài
                          </span>
                        ) : isNeedsAction ? (
                          <span className="violation-status-pill needs-action">
                            <AlertTriangle size={11} /> Cần xử lý
                          </span>
                        ) : (
                          <span className="violation-status-pill clean">
                            <ShieldCheck size={11} /> Chưa bị chế tài
                          </span>
                        )}
                        <span className={`badge ${levelTone[mucHienTai]}`}>
                          Hiện tại: {mucHienTai} — {levelLabel[mucHienTai]}
                        </span>
                        {mucDeXuat !== mucHienTai && (
                          <span className={`badge ${levelTone[mucDeXuat]}`}>
                            Đề xuất: {mucDeXuat} — {levelLabel[mucDeXuat]}
                          </span>
                        )}
                      </b>
                      <span className="small">
                        Xét chế tài: {num(r.soKhieuNaiTinhCheTai)} khiếu nại / {num(r.soNgayXetCheTai) || 30} ngày
                        {" · "}Cảnh báo từ {num(r.nguongCanhBao) || 3}, tạm khóa từ {num(r.nguongTamKhoa) || 6}
                        {" · "}Thời hạn khóa: {num(r.soNgayKhoaDeXuat) || 7} ngày
                      </span>
                      <span className="small">
                        {num(r.donHoanTat30Ngay)} đơn hoàn tất / 30 ngày ·{" "}
                        {num(r.soKhieuNaiChapNhan30Ngay)} khiếu nại chấp nhận
                        {r.tyLeViPham != null &&
                          ` · tỷ lệ ${(num(r.tyLeViPham) * 100).toFixed(1)}%`}
                        {" · "}
                        {num(r.diem90Ngay)} điểm (90 ngày)
                        {!!r.coViPhamAnToan30Ngay &&
                          " · có vi phạm an toàn thực phẩm"}
                      </span>
                      <span className="small">
                        {num(r.yeuCauDongY30Ngay)} yêu cầu đổi/hoàn người bán đã
                        đồng ý (30 ngày, chỉ để theo dõi, không tính điểm)
                      </span>
                      {locked && (
                        <span
                          className="small"
                          style={{ color: "#dc2626", fontWeight: 600 }}
                        >
                          Đang khóa
                          {r.khoaDen
                            ? ` đến ${formatApiDateTime(r.khoaDen)}`
                            : " vĩnh viễn"}
                          {!!r.lyDoKhoa && ` · Lý do: ${str(r.lyDoKhoa)}`}
                        </span>
                      )}
                    </div>
                    <div className="violation-actions">
                      {locked && (
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => unlock(id)}
                        >
                          <Unlock size={15} />
                          Mở khóa
                        </button>
                      )}
                      <button
                        className="primary"
                        onClick={() => setEditing(id)}
                      >
                        Áp dụng chế tài
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {totalItems > 0 && !loading && (
        <Pagination currentPage={validCurrentPage} totalItems={totalItems} pageSize={pageSize} pageSizeOptions={[10,20,50]} onPageChange={setCurrentPage} onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }} unit="cửa hàng" />
      )}
    </section>
  );
}
