import { useEffect, useState, type FormEvent } from "react";
import {
  Globe,
  Layers3,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Store,
  X,
} from "lucide-react";
import { list, num, request, send, str, type Raw } from "@stillgood/shared/api";
import { PaginatedList } from "../../../../packages/shared/paginated-list";
import { ValidatedForm } from "../components/validated-form";
import { EmptyState, LoadingState } from "./review-ui";
import "./categories-admin.css";

export function CategoriesAdmin({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<Raw | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<Raw | null>(null);
  const [scope, setScope] = useState("all");
  const [storeId, setStoreId] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    request("/api/categories?includeInactive=true&includeStoreCategories=true")
      .then((value) => {
        if (active) {
          setRows(list(value));
          setError("");
        }
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được danh mục.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  const term = query.trim().toLocaleLowerCase("vi");
  const stores = Array.from(
    new Map(
      rows
        .filter((row) => row.maCuaHang != null)
        .map(
          (row) =>
            [
              num(row.maCuaHang),
              str(row.tenCuaHang) || `Cửa hàng #${num(row.maCuaHang)}`,
            ] as const,
        ),
    ).entries(),
  );
  const shown = rows.filter(
    (row) =>
      (scope === "all" || (row.maCuaHang != null) === (scope === "store")) &&
      (!storeId || num(row.maCuaHang) === Number(storeId)) &&
      (status === "all" ||
        (row.trangThai === true) === (status === "active")) &&
      `${num(row.maDanhMuc)} ${str(row.tenDanhMuc)} ${str(row.moTa)} ${str(row.tenCuaHang)}`
        .toLocaleLowerCase("vi")
        .includes(term),
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canManage) return;
    const form = new FormData(event.currentTarget);
    const tenDanhMuc = String(form.get("tenDanhMuc") ?? "").trim();
    if (!tenDanhMuc) {
      setError("Vui lòng nhập tên danh mục.");
      return;
    }
    const id = num(editing?.maDanhMuc);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await send(
        id ? `/api/categories/${id}` : "/api/categories",
        id ? "PUT" : "POST",
        {
          tenDanhMuc,
          moTa: String(form.get("moTa") ?? "").trim() || null,
        },
      );
      setFormOpen(false);
      setEditing(null);
      setNotice(id ? "Đã cập nhật danh mục." : "Đã thêm danh mục.");
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được danh mục.");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus() {
    if (!pendingStatus || busy || !canManage) return;
    const row = pendingStatus;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await send(`/api/categories/${num(row.maDanhMuc)}`, "PUT", {
        tenDanhMuc: str(row.tenDanhMuc),
        moTa: str(row.moTa) || null,
        trangThai: row.trangThai !== true,
      });
      setPendingStatus(null);
      setNotice(
        row.trangThai === true
          ? "Đã ngừng sử dụng danh mục."
          : "Đã bật lại danh mục.",
      );
      setVersion((v) => v + 1);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không cập nhật được trạng thái.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="review-section categories-admin"
      aria-busy={loading || busy}
    >
      <header className="review-head">
        <div>
          <h2>
            <Layers3 size={22} /> Danh mục sản phẩm
          </h2>
          <p className="small">
            Quản lý danh mục chung toàn sàn và danh mục riêng của từng cửa hàng.
            Danh mục mới tại đây dùng chung toàn sàn.
          </p>
        </div>
        <div className="review-head-actions">
          <button
            type="button"
            className="secondary"
            disabled={loading || busy}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={16} className={loading ? "spin" : undefined} /> Làm mới
          </button>
          {canManage && (
            <button
              type="button"
              className="primary"
              disabled={busy || loading}
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
                setPendingStatus(null);
                setError("");
              }}
            >
              <Plus size={16} /> Thêm danh mục
            </button>
          )}
        </div>
      </header>

      {!canManage && (
        <p className="small">
          Tài khoản nhân viên được xem danh mục. Chỉ quản trị viên được thêm và
          chỉnh sửa.
        </p>
      )}

      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}

      {notice && (
        <p className="category-notice" role="status">
          {notice}
        </p>
      )}

      {formOpen && canManage && (
        <section
          className="panel category-editor"
          aria-label={editing ? "Sửa danh mục" : "Thêm danh mục"}
        >
          <h3>{editing ? "Sửa danh mục" : "Thêm danh mục"}</h3>
          {editing && (
            <p className="small">
              Phạm vi:{" "}
              {editing.maCuaHang == null
                ? "Chung toàn sàn"
                : str(editing.tenCuaHang) ||
                  `Cửa hàng #${num(editing.maCuaHang)}`}
              . Việc chỉnh sửa giữ nguyên phạm vi danh mục.
            </p>
          )}
          <ValidatedForm key={num(editing?.maDanhMuc)} onSubmit={save}>
            <label className="field">
              Tên danh mục
              <input
                name="tenDanhMuc"
                required
                maxLength={100}
                defaultValue={str(editing?.tenDanhMuc)}
                disabled={busy}
                autoFocus
              />
            </label>
            <label className="field">
              Mô tả
              <textarea
                name="moTa"
                maxLength={500}
                rows={3}
                defaultValue={str(editing?.moTa)}
                disabled={busy}
              />
            </label>
            <div className="actions">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Lưu danh mục"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setFormOpen(false);
                  setEditing(null);
                }}
              >
                <X size={16} /> Hủy
              </button>
            </div>
          </ValidatedForm>
        </section>
      )}

      {pendingStatus && canManage && (
        <section
          className="panel category-confirm"
          role="group"
          aria-label="Xác nhận thay đổi trạng thái"
        >
          <p>
            {pendingStatus.trangThai === true ? "Ngừng sử dụng" : "Bật lại"}{" "}
            danh mục <b>{str(pendingStatus.tenDanhMuc)}</b>?
          </p>
          <p className="small">
            Ngừng sử dụng sẽ ẩn danh mục khỏi danh sách chọn. Các sản phẩm đã
            gắn danh mục vẫn được giữ nguyên.
          </p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={changeStatus}
            >
              {busy ? "Đang cập nhật…" : "Xác nhận"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setPendingStatus(null)}
            >
              Hủy
            </button>
          </div>
        </section>
      )}

      <div className="panel category-filters">
        <label className="field">
          Phạm vi
          <select
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setStoreId("");
            }}
          >
            <option value="all">Tất cả danh mục</option>
            <option value="global">Chung toàn sàn</option>
            <option value="store">Riêng cửa hàng</option>
          </select>
        </label>
        {scope !== "global" && (
          <label className="field">
            Cửa hàng
            <select
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
            >
              <option value="">Tất cả cửa hàng</option>
              {stores.map(([id, name]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field category-search-field">
          Tìm kiếm
          <div className="category-search-box">
            <Search size={16} aria-hidden />
            <input
              type="search"
              aria-label="Tìm danh mục"
              placeholder="Tìm theo tên, mã hoặc mô tả…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="category-search-clear"
                aria-label="Xóa tìm kiếm"
                onClick={() => setQuery("")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </label>
        <label className="field">
          Trạng thái
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">Tất cả</option>
            <option value="active">Đang sử dụng</option>
            <option value="inactive">Ngừng sử dụng</option>
          </select>
        </label>
        <div className="category-stats-pill">
          <span className="stats-dot" />
          <span>
            <b>{shown.length}</b>/{rows.length} danh mục ·{" "}
            {rows.filter((row) => row.trangThai === true).length} đang sử dụng
          </span>
        </div>
      </div>

      {loading ? (
        <LoadingState variant="table" />
      ) : !shown.length ? (
        <EmptyState
          title="Không có danh mục"
          detail={
            rows.length
              ? "Thử thay đổi từ khóa hoặc trạng thái lọc."
              : "Chưa có danh mục dùng chung toàn sàn."
          }
        />
      ) : (
        <div className="panel table-wrap category-table-panel">
          <table className="category-table">
            <caption className="sr-only">
              Danh mục sản phẩm toàn sàn và cửa hàng
            </caption>
            <thead>
              <tr>
                <th style={{ width: 80 }}>Mã</th>
                <th style={{ width: 220 }}>Tên danh mục</th>
                <th style={{ width: 190 }}>Phạm vi / Cửa hàng</th>
                <th>Mô tả</th>
                <th style={{ width: 140 }}>Trạng thái</th>
                {canManage && <th style={{ width: 230, textAlign: "right" }}>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              <PaginatedList
                items={shown}
                table
                resetKey={`${query}:${status}:${scope}:${storeId}`}
                label="danh mục"
              >
                {(items) =>
                  items.map((row) => (
                    <tr key={num(row.maDanhMuc)}>
                      <td>
                        <span className="category-id-badge">#{num(row.maDanhMuc)}</span>
                      </td>
                      <td className="category-name-col">
                        <b>{str(row.tenDanhMuc)}</b>
                      </td>
                      <td>
                        {row.maCuaHang == null ? (
                          <span className="scope-tag global">
                            <Globe size={13} aria-hidden /> Chung toàn sàn
                          </span>
                        ) : (
                          <div className="scope-tag store">
                            <Store size={14} aria-hidden />
                            <div>
                              <b>
                                {str(row.tenCuaHang) ||
                                  `Cửa hàng #${num(row.maCuaHang)}`}
                              </b>
                              <div className="small">
                                Danh mục riêng · #{num(row.maCuaHang)}
                              </div>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="category-description">
                        {str(row.moTa) || <span className="empty-dash">—</span>}
                      </td>
                      <td>
                        <span
                          className={`badge ${row.trangThai === true ? "ok" : "neutral"}`}
                        >
                          {row.trangThai === true
                            ? "Đang sử dụng"
                            : "Ngừng sử dụng"}
                        </span>
                      </td>
                      {canManage && (
                        <td>
                          <div className="category-row-actions">
                            <button
                              type="button"
                              className="category-action-btn edit"
                              disabled={busy}
                              aria-label={`Sửa ${str(row.tenDanhMuc)}`}
                              onClick={() => {
                                setEditing(row);
                                setFormOpen(true);
                                setPendingStatus(null);
                                setError("");
                              }}
                            >
                              <Pencil size={14} /> <span>Sửa</span>
                            </button>
                            <button
                              type="button"
                              className={`category-action-btn ${row.trangThai === true ? "disable" : "enable"}`}
                              disabled={busy}
                              aria-label={`${row.trangThai === true ? "Ngừng sử dụng" : "Bật lại"} ${str(row.tenDanhMuc)}`}
                              onClick={() => {
                                setPendingStatus(row);
                                setFormOpen(false);
                              }}
                            >
                              <Power size={14} />{" "}
                              <span>
                                {row.trangThai === true
                                  ? "Ngừng sử dụng"
                                  : "Bật lại"}
                              </span>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                }
              </PaginatedList>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
