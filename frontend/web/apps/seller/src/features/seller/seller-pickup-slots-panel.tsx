"use client";
import { AlertCircle, Clock3, Pencil, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { list, num, request, send, str, type Raw } from "../../lib/api";

const weekdays = [
  [2, "Thứ 2"],
  [3, "Thứ 3"],
  [4, "Thứ 4"],
  [5, "Thứ 5"],
  [6, "Thứ 6"],
  [7, "Thứ 7"],
  [1, "Chủ nhật"],
] as const;

function todayIso() {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function addDaysIso(days: number) {
  return new Date(Date.now() + 7 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function parseHour(value: string) {
  const h = Number(value.split(":")[0]);
  return Number.isFinite(h) ? h : 9;
}

// Position for hour h on a 12-position ring: 0 at top, clockwise.
function ringPos(indexInRing: number, radius: number) {
  const angle = (indexInRing * 30 * Math.PI) / 180;
  return {
    top: `${50 - radius * Math.cos(angle)}%`,
    left: `${50 + radius * Math.sin(angle)}%`,
  };
}

// Pure visual: a 24h clock face (outer ring 0–11, inner ring 12–23).
// Picking a number only sets the hour — exact minutes are typed, not clicked.
function ClockFace({ hour, onPick }: { hour: number; onPick: (h: number) => void }) {
  const onOuter = hour < 12;
  const ringIndex = hour % 12;
  const handAngle = ringIndex * 30;
  const handLength = onOuter ? 62 : 40;
  return (
    <div className="clock-face">
      <div className="clock-hand-pivot" style={{ transform: `rotate(${handAngle}deg)` }}>
        <div className="clock-hand" style={{ height: `${handLength}px` }} />
      </div>
      <div className="clock-center" />
      {Array.from({ length: 12 }, (_, i) => (
        <button
          key={i}
          type="button"
          className={`clock-num outer${hour === i ? " selected" : ""}`}
          style={ringPos(i, 38)}
          onClick={() => onPick(i)}
        >
          {i}
        </button>
      ))}
      {Array.from({ length: 12 }, (_, i) => (
        <button
          key={i + 12}
          type="button"
          className={`clock-num inner${hour === i + 12 ? " selected" : ""}`}
          style={ringPos(i, 24)}
          onClick={() => onPick(i + 12)}
        >
          {i + 12}
        </button>
      ))}
    </div>
  );
}

// Hybrid: gõ trực tiếp giờ:phút vào ô input, hoặc bấm biểu tượng đồng hồ để
// mở bảng chọn trực quan (chỉ chọn nhanh theo giờ tròn; phút lẻ thì gõ tay).
function HybridTimeField({
  name,
  defaultValue,
  hasError,
  onChange,
}: {
  name: string;
  defaultValue: string;
  hasError?: boolean;
  onChange?: (val: string) => void;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  function updateValue(val: string) {
    setValue(val);
    onChange?.(val);
  }

  return (
    <div className="time-hybrid" ref={ref}>
      <div className={`time-hybrid-input${hasError ? " has-error" : ""}`}>
        <input
          name={name}
          type="text"
          inputMode="numeric"
          required
          pattern="^([01]\d|2[0-3]):[0-5]\d$"
          title="Định dạng giờ:phút, ví dụ 09:00"
          placeholder="HH:mm"
          value={value}
          onChange={(e) => updateValue(e.target.value)}
          onFocus={() => setOpen(true)}
        />
        <button
          type="button"
          className="time-hybrid-toggle"
          aria-label="Chọn giờ bằng đồng hồ"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Clock3 size={16} />
        </button>
      </div>
      {open && (
        <div className="time-hybrid-popover">
          <ClockFace
            hour={parseHour(value)}
            onPick={(h) => {
              updateValue(`${String(h).padStart(2, "0")}:00`);
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

function SlotEditForm({
  slot,
  busy,
  error,
  onSubmit,
  onCancel,
  onClearError,
}: {
  slot: Raw;
  busy: boolean;
  error?: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  onClearError?: () => void;
}) {
  const isEndInvalid = !!error && error.includes("sau giờ bắt đầu");
  return (
    <form className="pickup-slot-edit-form" onSubmit={onSubmit}>
      <label className="field">
        Từ
        <HybridTimeField
          name="gioBatDau"
          defaultValue={str(slot.gioBatDau)}
          onChange={onClearError}
        />
      </label>
      <label className={`field ${isEndInvalid ? "field-invalid" : ""}`}>
        Đến
        <HybridTimeField
          name="gioKetThuc"
          defaultValue={str(slot.gioKetThuc)}
          hasError={isEndInvalid}
          onChange={onClearError}
        />
        {isEndInvalid && (
          <span className="field-error" role="alert">
            <AlertCircle size={14} />
            <span>{error}</span>
          </span>
        )}
      </label>
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Hủy
        </button>
        <button className="primary" disabled={busy}>
          Lưu
        </button>
      </div>
      {error && !isEndInvalid && (
        <div className="pickup-slot-error" role="alert">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}
    </form>
  );
}

export function SellerPickupSlotsPanel({
  stores,
}: {
  stores: { id: number; name: string; status?: string }[];
}) {
  const approved = stores.filter((s) => s.status === "APPROVED");
  const [slots, setSlots] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<"weekly" | "date">("weekly");
  const [editing, setEditing] = useState<number | null>(null);

  useEffect(() => {
    if (!approved.length) return;
    let alive = true;
    request("/api/seller/pickup-slots")
      .then((v) => {
        if (alive) setSlots(list(v));
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Không tải được khung giờ.");
      });
    return () => {
      alive = false;
    };
    // approved is derived from stores; re-fetch when the store list or a save changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stores.length, version]);

  if (!approved.length)
    return (
      <section className="panel pickup-slots-panel">
        <h2>
          <Clock3 size={18} /> Khung giờ nhận hàng tại cửa hàng
        </h2>
        <p className="small">
          Cửa hàng cần được Admin phê duyệt trước khi bạn có thể mở khung giờ
          nhận hàng tại cửa hàng.
        </p>
      </section>
    );

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const maCuaHang = Number(form.get("maCuaHang"));
    const gioBatDau = str(form.get("gioBatDau"));
    const gioKetThuc = str(form.get("gioKetThuc"));
    setBusy(true);
    setError("");
    if (gioKetThuc <= gioBatDau) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      setBusy(false);
      return;
    }
    try {
      if (mode === "date") {
        await send("/api/seller/pickup-slots", "POST", {
          maCuaHang,
          ngayApDung: str(form.get("ngayApDung")),
          gioBatDau,
          gioKetThuc,
        });
        element.reset();
      } else {
        const days = form.getAll("thu").map(Number);
        if (!days.length) {
          setError("Chọn ít nhất một thứ trong tuần.");
          setBusy(false);
          return;
        }
        const results = await Promise.allSettled(
          days.map((thu) =>
            send("/api/seller/pickup-slots", "POST", { maCuaHang, thu, gioBatDau, gioKetThuc }),
          ),
        );
        const failed = results.filter((r) => r.status === "rejected");
        if (failed.length) {
          const first = failed[0] as PromiseRejectedResult;
          setError(
            failed.length === days.length
              ? first.reason instanceof Error
                ? first.reason.message
                : "Không tạo được khung giờ."
              : `Đã tạo ${days.length - failed.length}/${days.length} khung giờ. Một số ngày bị trùng hoặc lỗi.`,
          );
        } else {
          element.reset();
        }
      }
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được khung giờ.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(slot: Raw) {
    setBusy(true);
    setError("");
    try {
      await send(`/api/seller/pickup-slots/${num(slot.maKhungGio)}`, "PATCH", {
        trangThai: str(slot.trangThai) === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      });
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được khung giờ.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>, maKhungGio: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const gioBatDau = str(form.get("gioBatDau"));
    const gioKetThuc = str(form.get("gioKetThuc"));
    setBusy(true);
    setError("");
    if (gioKetThuc <= gioBatDau) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      setBusy(false);
      return;
    }
    try {
      await send(`/api/seller/pickup-slots/${maKhungGio}`, "PATCH", {
        gioBatDau: str(form.get("gioBatDau")),
        gioKetThuc: str(form.get("gioKetThuc")),
      });
      setEditing(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không sửa được khung giờ.");
    } finally {
      setBusy(false);
    }
  }

  const byStore = approved.map((store) => ({
    store,
    rows: slots.filter((s) => num(s.maCuaHang) === store.id),
  }));
  const editingSlot = slots.find((s) => num(s.maKhungGio) === editing);
  const isTimeError = !editingSlot && error.includes("sau giờ bắt đầu");
  const isWeekdayError = !editingSlot && error.includes("thứ trong tuần");
  const generalError = !editingSlot && !isTimeError && !isWeekdayError ? error : "";

  return (
    <section className="panel pickup-slots-panel">
      <h2>
        <Clock3 size={18} /> Khung giờ nhận hàng tại cửa hàng
      </h2>
      <p className="small">Khách chỉ được chọn các khung giờ bạn mở ở đây.</p>
      <form className="form-grid" onSubmit={create}>
        {approved.length > 1 ? (
          <label className="field">
            Cửa hàng
            <select name="maCuaHang" required>
              {approved.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="maCuaHang" value={approved[0].id} />
        )}
        <div className="field pickup-mode-field">
          Áp dụng cho
          <div className="segmented" role="radiogroup" aria-label="Áp dụng cho">
            <button
              type="button"
              className={mode === "weekly" ? "selected" : ""}
              aria-pressed={mode === "weekly"}
              onClick={() => {
                setMode("weekly");
                if (error) setError("");
              }}
            >
              Lặp lại hàng tuần
            </button>
            <button
              type="button"
              className={mode === "date" ? "selected" : ""}
              aria-pressed={mode === "date"}
              onClick={() => {
                setMode("date");
                if (error) setError("");
              }}
            >
              Một ngày cụ thể
            </button>
          </div>
        </div>
        {mode === "weekly" ? (
          <fieldset className="weekday-picker">
            <legend>Chọn các thứ</legend>
            {weekdays.map(([value, label]) => (
              <label key={value} className="weekday-check">
                <input
                  type="checkbox"
                  name="thu"
                  value={value}
                  defaultChecked={value === 2}
                  onChange={() => { if (error) setError(""); }}
                />
                {label}
              </label>
            ))}
            {isWeekdayError && (
              <span className="field-error" role="alert" style={{ width: "100%", marginTop: 8 }}>
                <AlertCircle size={14} />
                <span>{error}</span>
              </span>
            )}
          </fieldset>
        ) : (
          <label className="field">
            Ngày
            <input
              name="ngayApDung"
              type="date"
              required
              min={todayIso()}
              max={addDaysIso(60)}
              defaultValue={todayIso()}
              onChange={() => { if (error) setError(""); }}
            />
          </label>
        )}
        <label className="field">
          Từ
          <HybridTimeField
            name="gioBatDau"
            defaultValue="09:00"
            onChange={() => { if (error) setError(""); }}
          />
        </label>
        <label className={`field ${isTimeError ? "field-invalid" : ""}`}>
          Đến
          <HybridTimeField
            name="gioKetThuc"
            defaultValue="10:00"
            hasError={isTimeError}
            onChange={() => { if (error) setError(""); }}
          />
          {isTimeError && (
            <span className="field-error" role="alert">
              <AlertCircle size={14} />
              <span>{error}</span>
            </span>
          )}
        </label>
        {generalError && (
          <div className="pickup-slot-error" role="alert">
            <AlertCircle size={16} />
            <span>{generalError}</span>
          </div>
        )}
        <div className="actions">
          <button className="primary" disabled={busy}>
            <Plus size={16} /> Thêm khung giờ
          </button>
        </div>
      </form>
      {slots.length === 0 && <p className="list-empty">Chưa có khung giờ nào.</p>}
      {editingSlot && (
        <div className="pickup-slot-edit-panel">
          <p className="small">
            Đang sửa khung giờ ·{" "}
            {str(editingSlot.ngayApDung)
              ? `Ngày ${fmtDate(str(editingSlot.ngayApDung))}`
              : (weekdays.find(([value]) => value === num(editingSlot.thu))?.[1] ?? "")}
          </p>
          <SlotEditForm
            slot={editingSlot}
            busy={busy}
            error={error}
            onSubmit={(e) => saveEdit(e, num(editingSlot.maKhungGio))}
            onCancel={() => {
              setEditing(null);
              setError("");
            }}
            onClearError={() => { if (error) setError(""); }}
          />
        </div>
      )}
      {byStore
        .filter(({ rows }) => rows.length > 0)
        .map(({ store, rows }) => {
          const weekly = rows.filter((s) => !str(s.ngayApDung));
          const dated = rows
            .filter((s) => str(s.ngayApDung))
            .sort((a, b) => str(a.ngayApDung).localeCompare(str(b.ngayApDung)));
          return (
            <div key={store.id} className="pickup-slot-store-group">
              {byStore.length > 1 && <h3 className="pickup-slot-store-title">{store.name}</h3>}
              <div className="pickup-week-grid">
                {weekdays.map(([value, label]) => {
                  const dayRows = weekly
                    .filter((s) => num(s.thu) === value)
                    .sort((a, b) => str(a.gioBatDau).localeCompare(str(b.gioBatDau)));
                  return (
                    <div key={value} className="pickup-week-day">
                      <span className="pickup-week-day-label">{label}</span>
                      {dayRows.length === 0 ? (
                        <span className="pickup-week-day-empty">—</span>
                      ) : (
                        dayRows.map((slot) => {
                          const maKhungGio = num(slot.maKhungGio);
                          const active = str(slot.trangThai) === "ACTIVE";
                          return (
                            <div key={maKhungGio} className={`pickup-chip${active ? "" : " paused"}`}>
                              <span>{str(slot.gioBatDau)}–{str(slot.gioKetThuc)}</span>
                              <span className="pickup-chip-actions">
                                <button
                                  type="button"
                                  aria-label="Sửa khung giờ"
                                  disabled={busy}
                                  onClick={() => setEditing(maKhungGio)}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  aria-label={active ? "Tạm ngừng" : "Mở lại"}
                                  disabled={busy}
                                  onClick={() => toggle(slot)}
                                >
                                  {active ? <X size={12} /> : <Plus size={12} />}
                                </button>
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
              {dated.length > 0 && (
                <>
                  <h4 className="pickup-slot-dated-title">Khung giờ theo ngày cụ thể</h4>
                  <ul className="pickup-slot-list">
                    {dated.map((slot) => {
                      const maKhungGio = num(slot.maKhungGio);
                      const active = str(slot.trangThai) === "ACTIVE";
                      return (
                        <li key={maKhungGio} className="pickup-slot-row">
                          <span className="pickup-slot-info">
                            <span className="pickup-slot-badge date">
                              {fmtDate(str(slot.ngayApDung))}
                            </span>
                            <span>{str(slot.gioBatDau)}–{str(slot.gioKetThuc)}</span>
                            {!active && <span className="pickup-slot-badge paused">Tạm ngừng</span>}
                          </span>
                          <span className="pickup-slot-actions">
                            <button
                              type="button"
                              className="secondary"
                              disabled={busy}
                              onClick={() => setEditing(maKhungGio)}
                            >
                              <Pencil size={14} /> Sửa
                            </button>
                            <button className="secondary" disabled={busy} onClick={() => toggle(slot)}>
                              {active ? <X size={14} /> : <Plus size={14} />}
                              {active ? "Tạm ngừng" : "Mở lại"}
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          );
        })}
    </section>
  );
}
