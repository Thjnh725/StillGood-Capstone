"use client";
import { useEffect, useState } from "react";
import { list, num, raw, request, str, type Raw } from "../../lib/api";

function todayVn() {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Slots are defined in Vietnam time; the offset is fixed (UTC+7).
function slotStartMs(ngay: string, gioBatDau: string) {
  const time = gioBatDau.length === 5 ? `${gioBatDau}:00` : gioBatDau;
  return new Date(`${ngay}T${time}+07:00`).getTime();
}

export function PickupSlotPicker({
  storeId,
  deadlineMs,
  expiryMs,
}: {
  storeId: number;
  deadlineMs: number | undefined;
  expiryMs?: number;
}) {
  const today = todayVn();
  const [ngay, setNgay] = useState(today);
  const lastDay = deadlineMs !== undefined
    ? new Date(deadlineMs - 1 + 7 * 3600_000).toISOString().slice(0, 10) : addDays(today, 1);
  const maxDay = lastDay < addDays(today, 1) ? lastDay : addDays(today, 1);
  const dateError = !ngay ? "Vui lòng chọn ngày nhận hàng hợp lệ (dd/mm/yyyy)."
    : ngay < today ? "Không thể chọn ngày nhận hàng trong quá khứ."
    : ngay > maxDay ? "Chỉ được nhận hàng hôm nay hoặc ngày mai, trước hạn sử dụng của sản phẩm." : "";
  const [version, setVersion] = useState(0);
  const [cache, setCache] = useState<
    Record<string, { slots: Raw[]; error: string }>
  >({});

  const requestKey = `${storeId}|${ngay}`;
  const cached = cache[requestKey];
  const loading = !cached;
  const slots = cached ? cached.slots : [];
  const error = cached ? cached.error : "";

  useEffect(() => {
    if (!requestKey || dateError) return;
    let alive = true;
    request(`/api/stores/${storeId}/pickup-slots?ngay=${ngay}`)
      .then((v) => {
        const rawV = raw(v);
        const listSlots = Array.isArray(v)
          ? list(v)
          : list(rawV.khungGio ?? rawV.slots ?? rawV.items);
        if (alive) {
          setCache((prev) => ({
            ...prev,
            [requestKey]: { slots: listSlots, error: "" },
          }));
        }
      })
      .catch((e) => {
        if (alive) {
          setCache((prev) => ({
            ...prev,
            [requestKey]: {
              slots: [],
              error:
                e instanceof Error ? e.message : "Không tải được khung giờ.",
            },
          }));
        }
      });
    return () => {
      alive = false;
    };
  }, [requestKey, storeId, ngay, version, dateError]);

  return (
    <div className="pickup-choice-box">
      <fieldset className="pickup-choice-group">
        <legend>Chọn ngày đến nhận</legend>
        <div className="pickup-choice-grid">
          {[0, 1].map((offset) => {
            const day = addDays(today, offset);
            const disabled = day > maxDay;
            return <label className="pickup-choice" key={day}>
              <input type="radio" name={`ngayNhan-${storeId}`} value={day}
                checked={ngay === day && !disabled} disabled={disabled} required
                onChange={() => setNgay(day)} />
              <span><strong>{offset === 0 ? "Hôm nay" : "Ngày mai"}</strong>
                <small>{day.slice(8, 10)}/{day.slice(5, 7)}</small>
                {disabled && <small>Quá hạn sản phẩm</small>}
              </span>
            </label>;
          })}
        </div>
        {dateError && <span className="field-error" id={`pickup-date-error-${storeId}`} role="alert">{dateError}</span>}
      </fieldset>
      <fieldset className="pickup-choice-group" key={ngay}>
        <legend>Chọn khung giờ</legend>
        {loading && !dateError && <p role="status">Đang tải khung giờ…</p>}
        <div className="pickup-choice-grid">
          {slots.map((s) => {
            const slotId = num(s.maKhungGio ?? s.MaKhungGio ?? s.id);
            const startTime = str(s.gioBatDau ?? s.GioBatDau);
            const endTime = str(s.gioKetThuc ?? s.GioKetThuc);
            const start = slotStartMs(ngay, startTime);
            const end = slotStartMs(ngay, endTime);
            const current = Date.now();
            const tooLate = (deadlineMs !== undefined && (Math.max(start, current) >= deadlineMs || end > deadlineMs))
              || (expiryMs !== undefined && end >= expiryMs);
            const passed = end <= current;
            const disabled = !!dateError || loading || tooLate || passed;
            return (
              <label className="pickup-choice" key={slotId}>
                <input type="radio" name={`khungGio-${storeId}`} value={slotId} disabled={disabled} required />
                <span><strong>{startTime} – {endTime}</strong>
                  {(tooLate || passed) && <small>{tooLate ? "Vượt hạn nhận hàng" : "Đã qua"}</small>}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {!loading && !slots.length && !error && (
        <p className="small">
          Không còn khung giờ nhận hàng chưa kết thúc trong ngày này. Vui lòng chọn ngày khác.
        </p>
      )}
      {error && (
        <div
          className="warning"
          role="alert"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              setCache((prev) => {
                const next = { ...prev };
                delete next[requestKey];
                return next;
              });
              setVersion((v) => v + 1);
            }}
          >
            Thử lại
          </button>
        </div>
      )}
      <p className="pickup-choice-note">Miễn phí vận chuyển khi nhận tại cửa hàng</p>
    </div>
  );
}
