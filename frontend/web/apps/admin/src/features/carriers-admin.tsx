import { PaginatedList } from "../../../../packages/shared/paginated-list";
import { request } from "@stillgood/shared/api";
import { ValidatedForm } from "../components/validated-form";
import { useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, RefreshCw, Truck, X } from "lucide-react";
import { list, num, raw, send, str, type Raw } from "@stillgood/shared/api";
import { LoadingState } from "./review-ui";

function CarrierForm({
  defaultValue,
  busy,
  onSubmit,
  onCancel,
}: {
  defaultValue?: Raw;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <ValidatedForm className="carrier-form" onSubmit={onSubmit}>
      <label className="field">
        Mã đơn vị
        <input
          name="maDonVi"
          required
          maxLength={30}
          defaultValue={str(defaultValue?.maDonVi)}
        />
      </label>
      <label className="field">
        Tên đơn vị
        <input
          name="tenDVVC"
          required
          maxLength={100}
          defaultValue={str(defaultValue?.tenDVVC)}
        />
      </label>
      <label className="field">
        Trạng thái
        <select
          name="trangThai"
          defaultValue={str(defaultValue?.trangThai) || "ACTIVE"}
        >
          <option value="ACTIVE">Hoạt động</option>
          <option value="INACTIVE">Ngừng hoạt động</option>
        </select>
      </label>
      <label className="field">
        <span>
          Khu vực phục vụ{" "}
          <span className="hint">(để trống = phục vụ mọi nơi)</span>
        </span>
        <input
          name="khuVucPhucVu"
          maxLength={400}
          placeholder="VD: Thành phố Hồ Chí Minh, Hà Nội"
          defaultValue={str(defaultValue?.khuVucPhucVu)}
        />
      </label>
      <label className="field">
        Cước cơ bản (đ)
        <input
          name="cuocCoBan"
          type="number"
          min={0}
          step={1000}
          defaultValue={
            defaultValue?.cuocCoBan != null ? num(defaultValue.cuocCoBan) : ""
          }
        />
      </label>
      <label className="field">
        Tỷ lệ giao thành công (%)
        <input
          name="tyLeGiaoThanhCong"
          type="number"
          min={0}
          max={100}
          step={0.1}
          defaultValue={
            defaultValue?.tyLeGiaoThanhCong != null
              ? num(defaultValue.tyLeGiaoThanhCong)
              : ""
          }
        />
      </label>
      <label className="field">
        Ưu tiên <span className="hint">(số nhỏ hơn được ưu tiên hơn)</span>
        <input
          name="uuTien"
          type="number"
          min={0}
          max={1000}
          defaultValue={num(defaultValue?.uuTien ?? 100)}
        />
      </label>
      <label className="field checkbox-field">
        <input
          type="checkbox"
          name="laDonViNoiBo"
          defaultChecked={defaultValue?.laDonViNoiBo === true}
        />
        Đơn vị nội bộ
      </label>
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Hủy
        </button>
        <button className="primary" disabled={busy}>
          {busy ? "Đang lưu…" : "Lưu"}
        </button>
      </div>
    </ValidatedForm>
  );
}

export function CarriersAdmin() {
  const [rows, setRows] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    request("/api/shipping/admin/carriers")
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

  function payload(form: FormData) {
    return {
      maDonVi: str(form.get("maDonVi")).trim(),
      tenDVVC: str(form.get("tenDVVC")).trim(),
      trangThai: str(form.get("trangThai")),
      khuVucPhucVu: str(form.get("khuVucPhucVu")).trim() || null,
      cuocCoBan: form.get("cuocCoBan") ? Number(form.get("cuocCoBan")) : null,
      tyLeGiaoThanhCong: form.get("tyLeGiaoThanhCong")
        ? Number(form.get("tyLeGiaoThanhCong"))
        : null,
      uuTien: Number(form.get("uuTien") || 100),
      laDonViNoiBo: form.get("laDonViNoiBo") === "on",
    };
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await send("/api/shipping/admin/carriers", "POST", payload(form));
      setCreating(false);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không tạo được đơn vị vận chuyển.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await send(`/api/shipping/admin/carriers/${id}`, "PUT", payload(form));
      setEditingId(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không cập nhật được đơn vị vận chuyển.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="review-section">
      <header className="review-head">
        <div>
          <h2>Đơn vị vận chuyển</h2>
        </div>
        <div className="review-head-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={16} className={loading ? "spin" : undefined} />
            Làm mới
          </button>
          <button
            className="primary"
            onClick={() => {
              setEditingId(null);
              setCreating((c) => !c);
            }}
          >
            {creating ? <X size={16} /> : <Plus size={16} />}
            {creating ? "Đóng" : "Thêm đơn vị"}
          </button>
        </div>
      </header>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {creating && (
        <div className="panel">
          <CarrierForm
            busy={busy}
            onSubmit={submitCreate}
            onCancel={() => setCreating(false)}
          />
        </div>
      )}
      {loading ? (
        <div className="panel">
          <LoadingState />
        </div>
      ) : (
        <ul className="carrier-list">
          {(<PaginatedList items={rows} list>{(pageItems) => pageItems.map((c) => {
            const id = num(c.maDVVC);
            return (
              <li className="panel carrier-row-panel" key={id}>
                {editingId === id ? (
                  <CarrierForm
                    defaultValue={c}
                    busy={busy}
                    onSubmit={(e) => submitEdit(e, id)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <div className="carrier-row">
                    <span className="carrier-row-icon" aria-hidden="true">
                      <Truck size={18} />
                    </span>
                    <div className="carrier-row-info">
                      <b>
                        {str(c.tenDVVC)}{" "}
                        <span
                          className={`badge ${c.trangThai === "ACTIVE" ? "ok" : "bad"}`}
                        >
                          {c.trangThai === "ACTIVE"
                            ? "Hoạt động"
                            : "Ngừng hoạt động"}
                        </span>
                      </b>
                      <span className="small">Mã: {str(c.maDonVi)}</span>
                      <span className="small">
                        Khu vực: {str(c.khuVucPhucVu) || "Mọi nơi"} · Ưu tiên:{" "}
                        {num(c.uuTien)}
                        {c.cuocCoBan != null &&
                          ` · Cước: ${num(c.cuocCoBan).toLocaleString("vi-VN")}đ`}
                        {c.tyLeGiaoThanhCong != null &&
                          ` · Tỷ lệ thành công: ${num(c.tyLeGiaoThanhCong)}%`}
                      </span>
                    </div>
                    <button
                      className="secondary"
                      onClick={() => {
                        setCreating(false);
                        setEditingId(id);
                      }}
                    >
                      <Pencil size={15} />
                      Sửa
                    </button>
                  </div>
                )}
              </li>
            );
          })}</PaginatedList>)}
        </ul>
      )}
    </section>
  );
}
