import { PaginatedList } from "../../../../packages/shared/paginated-list";
import { normalizeUsername, registrationUsernameError } from "../../../../packages/shared/credentials";
import { ValidatedForm } from "../components/validated-form";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Eye,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  UserPlus,
  X,
} from "lucide-react";
import {
  list,
  money,
  num,
  raw,
  request,
  str,
  type Raw,
  formatApiDateTime,
} from "@stillgood/shared/api";
import { EmptyState, LoadingState } from "./review-ui";

/** Shipper accounts and the dispatch board. The API is the source of truth for every rule (capacity, same carrier,
 * legal state): this screen only mirrors it to explain why a button is unavailable, and shows the API's refusal. */

const WORK: Record<string, string> = {
  AVAILABLE: "Sẵn sàng",
  BUSY: "Bận",
  OFFLINE: "Nghỉ",
};
const SHIPMENT: Record<string, string> = {
  READY_FOR_PICKUP: "Chờ shipper nhận",
  ASSIGNED: "Đã phân công",
  PICKED_UP: "Đã lấy hàng",
  IN_TRANSIT: "Đang vận chuyển",
  OUT_FOR_DELIVERY: "Đang giao",
  DELIVERY_FAILED: "Giao thất bại",
  RESCHEDULED: "Hẹn giao lại",
  RETURNING: "Đang hoàn hàng",
};
const fmt = (v: unknown) =>
  v
    ? formatApiDateTime(v, {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "—";

function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, input, select")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const items = [
        ...ref.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), input, select, a[href]",
        ),
      ];
      if (!items.length) return;
      const first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="ship-admin-scrim"
    >
      <div
        className="ship-admin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
      >
        <header>
          <h3>{title}</h3>
          <button
            type="button"
            className="icon-button"
            aria-label="Đóng"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function WorkBadge({ value }: { value: string }) {
  return (
    <span
      className={`badge ${value === "AVAILABLE" ? "ok" : value === "BUSY" ? "info" : "pending"}`}
    >
      {WORK[value] ?? value}
    </span>
  );
}
function AccountBadge({ value }: { value: string }) {
  return (
    <span className={`badge ${value === "ACTIVE" ? "ok" : "bad"}`}>
      {value === "ACTIVE" ? "Hoạt động" : "Đã khóa"}
    </span>
  );
}
function Load({ n, max }: { n: number; max: number }) {
  return (
    <span
      className={`ship-load${n >= max ? " full" : ""}`}
      aria-label={`Đang phụ trách ${n} trên tối đa ${max} đơn`}
    >
      {n}/{max}
      {n >= max && <span className="small"> · đầy</span>}
    </span>
  );
}

// ------------------------------------------------------------------ shippers
export function ShippersAdmin() {
  const [rows, setRows] = useState<Raw[]>([]);
  const [carriers, setCarriers] = useState<Raw[]>([]);
  const [carrier, setCarrier] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [detail, setDetail] = useState<Raw | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c] = await Promise.all([
        request(`/api/admin/shippers${carrier ? `?carrierId=${carrier}` : ""}`),
        request("/api/shipping/admin/carriers"),
      ]);
      setRows(list(s));
      setCarriers(list(c));
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không tải được danh sách shipper.",
      );
    } finally {
      setLoading(false);
    }
  }, [carrier, version]);
  useEffect(() => {
    load();
  }, [load, version]);

  async function open(id: number) {
    setDetailBusy(true);
    try {
      setDetail(raw(await request(`/api/admin/shippers/${id}`)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được chi tiết.");
    } finally {
      setDetailBusy(false);
    }
  }
  async function toggle(row: Raw) {
    const to = str(row.trangThaiTaiKhoan) === "ACTIVE" ? "DISABLED" : "ACTIVE";
    if (
      to === "DISABLED" &&
      !window.confirm(
        `Khóa tài khoản của ${str(row.hoTen)}? Shipper sẽ không đăng nhập được nữa.`,
      )
    )
      return;
    setBusy(true);
    try {
      await request(`/api/admin/shippers/${num(row.maShipper)}/status`, {
        method: "PUT",
        body: JSON.stringify({ trangThai: to }),
      });
      setNotice(
        `${to === "DISABLED" ? "Đã khóa" : "Đã mở khóa"} tài khoản ${str(row.hoTen)}.`,
      );
      setDetail(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được.");
    } finally {
      setBusy(false);
    }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const usernameError = registrationUsernameError(str(f.get("taiKhoan")), false);
      if (usernameError) throw new Error(usernameError);
      await request("/api/admin/shippers", {
        method: "POST",
        body: JSON.stringify({
          maDVVC: Number(f.get("carrier")),
          hoTen: str(f.get("hoTen")).trim(),
          sdt: str(f.get("sdt")).trim(),
          taiKhoan: normalizeUsername(str(f.get("taiKhoan"))),
          matKhau: str(f.get("matKhau")),
          laDieuPhoi: f.get("dieuPhoi") === "on",
        }),
      });
      setCreating(false);
      setNotice("Đã tạo tài khoản shipper.");
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được tài khoản.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="review-section">
      <header className="review-head">
        <div>
          <h2>Quản lý người giao hàng</h2>
        </div>
        <div className="review-head-actions">
          <label className="ship-filter">
            <span className="sr-only">Lọc theo đơn vị vận chuyển</span>
            <select
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              aria-label="Lọc theo đơn vị vận chuyển"
            >
              <option value="">Tất cả đơn vị</option>
              {carriers.map((c) => (
                <option key={num(c.maDVVC)} value={num(c.maDVVC)}>
                  {str(c.tenDVVC)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            disabled={loading}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={16} className={loading ? "spin" : undefined} /> Làm
            mới
          </button>
          <button className="primary" onClick={() => setCreating(true)}>
            <UserPlus size={16} /> Thêm shipper
          </button>
        </div>
      </header>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => setVersion((v) => v + 1)}
          >
            Thử lại
          </button>
        </p>
      )}
      {loading && !rows.length ? (
        <div className="panel">
          <LoadingState variant="table" />
        </div>
      ) : !rows.length ? (
        <div className="panel">
          <EmptyState
            title="Chưa có shipper"
            detail="Bấm “Thêm shipper” để tạo tài khoản đầu tiên."
          />
        </div>
      ) : (
        <div className="panel ship-table-wrap">
          <table className="ship-table">
            <caption className="sr-only">Danh sách người giao hàng</caption>
            <thead>
              <tr>
                <th>Shipper</th>
                <th>Số điện thoại</th>
                <th>Đơn vị vận chuyển</th>
                <th>Làm việc</th>
                <th>Tài khoản</th>
                <th>Đang phụ trách</th>
                <th>Tạo lúc</th>
                <th>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(<PaginatedList items={rows} table>{(pageItems) => pageItems.map((r) => (
                <tr key={num(r.maShipper)}>
                  <td data-label="Shipper">
                    <b>{str(r.hoTen)}</b>
                    {r.laDieuPhoi === true && (
                      <span className="badge info"> Điều phối</span>
                    )}
                    <br />
                    <span className="small">{str(r.taiKhoan)}</span>
                  </td>
                  <td data-label="Điện thoại">{str(r.sdt)}</td>
                  <td data-label="Đơn vị">{str(r.tenDVVC)}</td>
                  <td data-label="Làm việc">
                    <WorkBadge value={str(r.trangThaiLamViec)} />
                  </td>
                  <td data-label="Tài khoản">
                    <AccountBadge value={str(r.trangThaiTaiKhoan)} />
                  </td>
                  <td data-label="Phụ trách">
                    <Load n={num(r.dangPhuTrach)} max={num(r.toiDa)} />
                  </td>
                  <td data-label="Tạo lúc">{fmt(r.createdAt)}</td>
                  <td>
                    <div className="ship-actions">
                    <button
                      className="secondary"
                      onClick={() => open(num(r.maShipper))}
                      disabled={detailBusy}
                      aria-label={`Xem chi tiết ${str(r.hoTen)}`}
                    >
                      <Eye size={15} /> Chi tiết
                    </button>
                    <button
                      className="secondary"
                      onClick={() => toggle(r)}
                      disabled={busy}
                      aria-label={`${str(r.trangThaiTaiKhoan) === "ACTIVE" ? "Khóa" : "Mở khóa"} tài khoản ${str(r.hoTen)}`}
                    >
                      {str(r.trangThaiTaiKhoan) === "ACTIVE" ? (
                        <>
                          <Lock size={15} /> Khóa
                        </>
                      ) : (
                        <>
                          <LockOpen size={15} /> Mở khóa
                        </>
                      )}
                    </button>
                    </div>
                  </td>
                </tr>
              ))}</PaginatedList>)}
            </tbody>
          </table>
        </div>
      )}
      {creating && (
        <Dialog
          title="Thêm tài khoản shipper"
          onClose={() => setCreating(false)}
        >
          <ValidatedForm className="carrier-form" onSubmit={create}>
            <label className="field">
              Đơn vị vận chuyển
              <select name="carrier" required defaultValue="">
                <option value="" disabled>
                  Chọn đơn vị…
                </option>
                {carriers
                  .filter((c) => str(c.trangThai) === "ACTIVE")
                  .map((c) => (
                    <option key={num(c.maDVVC)} value={num(c.maDVVC)}>
                      {str(c.tenDVVC)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Họ tên
              <input name="hoTen" required maxLength={100} autoComplete="off" />
            </label>
            <label className="field">
              Số điện thoại
              <input
                name="sdt"
                required
                maxLength={15}
                inputMode="tel"
                autoComplete="off"
              />
            </label>
            <label className="field">
              Tên đăng nhập
              <input
                name="taiKhoan"
                placeholder="Không có khoảng trắng ở giữa"
                required

                autoComplete="off"
              />
            </label>
            <label className="field">
              Mật khẩu <span className="hint">(tối thiểu 8 ký tự)</span>
              <input
                name="matKhau"
                type={showNewPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
              />
              <button type="button" aria-pressed={showNewPassword} onClick={() => setShowNewPassword(!showNewPassword)}>{showNewPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}</button>
            </label>
            <label className="field checkbox-field">
              <input type="checkbox" name="dieuPhoi" /> Là điều phối viên (được
              phân công đơn cho shipper cùng đơn vị)
            </label>
            <div className="actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setCreating(false)}
              >
                Hủy
              </button>
              <button className="primary" disabled={busy}>
                <Plus size={15} /> {busy ? "Đang tạo…" : "Tạo tài khoản"}
              </button>
            </div>
          </ValidatedForm>
        </Dialog>
      )}
      {detail && (
        <Dialog
          title={`Shipper ${str(detail.hoTen)}`}
          onClose={() => setDetail(null)}
        >
          <dl className="ship-detail-facts">
            <dt>Tài khoản</dt>
            <dd>{str(detail.taiKhoan)}</dd>
            <dt>Số điện thoại</dt>
            <dd>{str(detail.sdt)}</dd>
            <dt>Đơn vị</dt>
            <dd>{str(detail.tenDVVC)}</dd>
            <dt>Làm việc</dt>
            <dd>
              <WorkBadge value={str(detail.trangThaiLamViec)} />
            </dd>
            <dt>Tài khoản</dt>
            <dd>
              <AccountBadge value={str(detail.trangThaiTaiKhoan)} />
            </dd>
            <dt>Đang phụ trách</dt>
            <dd>
              <Load n={num(detail.dangPhuTrach)} max={num(detail.toiDa)} />
            </dd>
            <dt>Đã giao</dt>
            <dd>{num(detail.daGiao)} đơn</dd>
            <dt>Tạo lúc</dt>
            <dd>{fmt(detail.createdAt)}</dd>
          </dl>
          <h4>Đơn đang phụ trách</h4>
          {list(detail.parcels).length === 0 ? (
            <p className="small">Không có đơn nào.</p>
          ) : (
            <ul className="ship-parcels">
              {list(detail.parcels).map((p) => (
                <li key={num(p.maDonHang)}>
                  <b>{str(p.maVanDon)}</b>{" "}
                  <span className="badge info">
                    {SHIPMENT[str(p.trangThai)] ?? str(p.trangThai)}
                  </span>
                  <span className="small">
                    {" "}
                    · {str(p.tenNguoiNhan)} · {str(p.diaChiNhan)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            <button
              className="secondary"
              onClick={() => toggle(detail)}
              disabled={busy}
            >
              {str(detail.trangThaiTaiKhoan) === "ACTIVE"
                ? "Khóa tài khoản"
                : "Mở khóa tài khoản"}
            </button>
            <button className="primary" onClick={() => setDetail(null)}>
              Đóng
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ dispatch
export function DispatchAdmin() {
  const [queue, setQueue] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const [target, setTarget] = useState<Raw | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    request("/api/dispatch/queue")
      .then((v) => {
        if (alive) {
          setQueue(list(v));
          setError("");
        }
      })
      .catch(
        (e) =>
          alive &&
          setError(
            e instanceof Error
              ? e.message
              : "Không tải được hàng chờ phân công.",
          ),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [version]);

  return (
    <section className="review-section">
      <header className="review-head">
        <div>
          <h2>Điều phối giao hàng</h2>
        </div>
        <div className="review-head-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={16} className={loading ? "spin" : undefined} /> Làm
            mới
          </button>
        </div>
      </header>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => setVersion((v) => v + 1)}
          >
            Thử lại
          </button>
        </p>
      )}
      {loading && !queue.length ? (
        <div className="panel">
          <LoadingState variant="table" />
        </div>
      ) : !queue.length ? (
        <div className="panel">
          <EmptyState
            title="Không có đơn chờ phân công"
            detail="Đơn xuất hiện ở đây khi cửa hàng báo hàng sẵn sàng bàn giao."
          />
        </div>
      ) : (
        <div className="panel ship-table-wrap">
          <table className="ship-table ship-queue-table">
            <caption className="sr-only">Đơn chờ phân công shipper</caption>
            <colgroup>
              <col style={{ width: "11%" }} /><col style={{ width: "17%" }} />
              <col style={{ width: "21%" }} /><col style={{ width: "14%" }} />
              <col style={{ width: "10%" }} /><col style={{ width: "10%" }} />
              <col style={{ width: "7%" }} /><col style={{ width: "10%" }} />
            </colgroup>
            <thead>
              <tr>
                <th>Mã vận đơn</th>
                <th>Cửa hàng / nơi lấy</th>
                <th>Nơi giao</th>
                <th>Dịch vụ</th>
                <th>Thanh toán</th>
                <th>Đơn vị</th>
                <th>Shipper</th>
                <th style={{ textAlign: "right" }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {(<PaginatedList items={queue} table>{(pageItems) => pageItems.map((q) => (
                <tr key={num(q.maDonHang)}>
                  <td data-label="Mã vận đơn">
                    <b>{str(q.maVanDon)}</b>
                    <br />
                    <span className="badge info">
                      {SHIPMENT[str(q.trangThai)] ?? str(q.trangThai)}
                    </span>
                  </td>
                  <td data-label="Nơi lấy">
                    <b>{str(q.tenCuaHang)}</b>
                    <br />
                    <span className="small">{str(q.diaChiLay)}</span>
                  </td>
                  <td data-label="Nơi giao">
                    {str(q.tenNguoiNhan)}
                    <br />
                    <span className="small">{str(q.diaChiGiao)}</span>
                  </td>
                  <td data-label="Dịch vụ">
                    {str(q.loaiDichVu) === "EXPRESS" ? "Hỏa tốc" : "Tiêu chuẩn"}
                    <br />
                    <span className="small">
                      Giao dự kiến: {fmt(q.thoiGianGiaoDuKien)}
                    </span>
                  </td>
                  <td data-label="Thanh toán">
                    {num(q.soTienCOD) > 0 ? (
                      <>
                        Thu hộ <b>{money(num(q.soTienCOD))}</b>
                      </>
                    ) : (
                      "Đã thanh toán"
                    )}
                  </td>
                  <td data-label="Đơn vị">{str(q.tenDVVC)}</td>
                  <td data-label="Shipper">
                    {str(q.tenShipper) || (
                      <span className="small">Chưa có</span>
                    )}
                  </td>
                  <td>
                    <div className="ship-actions">
                    <button
                      className="primary"
                      onClick={() => setTarget(q)}
                      aria-label={`${q.maShipper ? "Đổi shipper" : "Gán shipper"} cho vận đơn ${str(q.maVanDon)}`}
                    >
                      {q.maShipper ? "Đổi shipper" : "Gán shipper"}
                    </button>
                    </div>
                  </td>
                </tr>
              ))}</PaginatedList>)}
            </tbody>
          </table>
        </div>
      )}
      {target && (
        <AssignDialog
          parcel={target}
          onClose={() => setTarget(null)}
          onDone={(msg) => {
            setTarget(null);
            setNotice(msg);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </section>
  );
}

function AssignDialog({
  parcel,
  onClose,
  onDone,
}: {
  parcel: Raw;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [shippers, setShippers] = useState<Raw[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  // one key per intention: a double click or a retry after a dropped connection is applied once
  const key = useRef(crypto.randomUUID());

  useEffect(() => {
    request(`/api/dispatch/shippers?carrierId=${num(parcel.maDVVC)}`)
      .then((v) => setShippers(list(v)))
      .catch((e) =>
        setError(
          e instanceof Error ? e.message : "Không tải được danh sách shipper.",
        ),
      );
  }, [parcel]);

  const reason = (s: Raw): string => {
    if (str(s.trangThaiTaiKhoan) !== "ACTIVE") return "Tài khoản đã bị khóa";
    if (num(s.maShipper) === num(parcel.maShipper))
      return "Đang phụ trách đơn này";
    if (num(s.dangPhuTrach) >= num(s.toiDa))
      return `Đã đủ ${num(s.toiDa)}/${num(s.toiDa)} đơn`;
    return "";
  };
  const order = ["AVAILABLE", "BUSY", "OFFLINE"];
  const sorted = [...(shippers ?? [])].sort(
    (a, b) =>
      (reason(a) ? 1 : 0) - (reason(b) ? 1 : 0) ||
      order.indexOf(str(a.trangThaiLamViec)) -
        order.indexOf(str(b.trangThaiLamViec)) ||
      num(a.dangPhuTrach) - num(b.dangPhuTrach),
  );

  async function submit() {
    if (choice == null) return;
    setBusy(true);
    setError("");
    try {
      await request(
        `/api/dispatch/shipments/${encodeURIComponent(str(parcel.maVanDon))}/assign`,
        {
          method: "POST",
          body: JSON.stringify({ shipperId: choice }),
          headers: { "Idempotency-Key": key.current },
        },
      );
      onDone(`Đã phân công vận đơn ${str(parcel.maVanDon)}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không phân công được.");
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`Phân công vận đơn ${str(parcel.maVanDon)}`}
      onClose={onClose}
    >
      <p className="small">
        {str(parcel.tenCuaHang)} → {str(parcel.tenNguoiNhan)} ·{" "}
        {str(parcel.tenDVVC)}
      </p>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {!shippers && !error ? (
        <LoadingState variant="table" />
      ) : (
        <fieldset className="ship-choices">
          <legend className="sr-only">Chọn shipper</legend>
          {sorted.length === 0 && (
            <p className="small">Đơn vị này chưa có shipper.</p>
          )}
          {(<PaginatedList items={sorted}>{(pageItems) => pageItems.map((s) => {
            const why = reason(s);
            const id = num(s.maShipper);
            return (
              <label
                key={id}
                className={`ship-choice${why ? " disabled" : ""}${choice === id ? " selected" : ""}`}
              >
                <input
                  type="radio"
                  name="shipper"
                  value={id}
                  disabled={!!why || busy}
                  checked={choice === id}
                  onChange={() => setChoice(id)}
                  aria-describedby={why ? `why-${id}` : undefined}
                />
                <span className="ship-choice-main">
                  <b>{str(s.hoTen)}</b>
                  <span className="small">{str(s.sdt)}</span>
                </span>
                <WorkBadge value={str(s.trangThaiLamViec)} />
                <Load n={num(s.dangPhuTrach)} max={num(s.toiDa)} />
                {why && (
                  <span id={`why-${id}`} className="ship-choice-why small">
                    {why}
                  </span>
                )}
              </label>
            );
          })}</PaginatedList>)}
        </fieldset>
      )}
      <div className="actions">
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Hủy
        </button>
        <button
          type="button"
          className="primary"
          onClick={submit}
          disabled={choice == null || busy}
        >
          {busy ? "Đang phân công…" : "Phân công"}
        </button>
      </div>
    </Dialog>
  );
}
