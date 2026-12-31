import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";

const pad = (n: number) => String(n).padStart(2, "0");
export const displayDate = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
export function readDate(value: string) {
  const [day, month, year] = value.split("/").map(Number);
  const parsed = new Date(year, month - 1, day);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function canGoToPreviousMonth(month: Date, minimum: Date | null) {
  return !minimum || month.getFullYear() * 12 + month.getMonth() > minimum.getFullYear() * 12 + minimum.getMonth();
}

export function PromotionDateTimePicker({ id, value, onChange, kind, label, disabled, min, ...aria }: {
  id?: string; value: string; onChange: (value: string) => void;
  kind: "date" | "time"; label: string; disabled?: boolean; min?: string;
  "aria-describedby"?: string; "aria-invalid"?: true;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => kind === "date" ? readDate(value) : new Date());
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const nextMonthBtn = useRef<HTMLButtonElement>(null);
  const pointerInside = useRef(false);
  const popupId = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    root.current?.querySelector<HTMLElement>('[aria-current="date"], select, .promo-calendar-day:not(:disabled)')?.focus();
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const choose = (next: string) => { onChange(next); setOpen(false); trigger.current?.focus(); };
  const [hour, minute] = value.split(":").map(Number);
  const minMinutes = kind === "time" && min ? Number(min.slice(0, 2)) * 60 + Number(min.slice(3)) : 0;
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const minimum = kind === "date" && min ? readDate(min) : null;
  const prevMonthDisabled = !canGoToPreviousMonth(month, minimum);
  return (
    <div
      className="promo-picker"
      ref={root}
      onPointerDownCapture={() => {
        pointerInside.current = true;
        setTimeout(() => { pointerInside.current = false; }, 0);
      }}
      onBlur={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        if (e.relatedTarget === null && pointerInside.current) return;
        setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); trigger.current?.focus(); }
      }}
    >
      <button {...aria} id={id} ref={trigger} type="button" className="promo-picker-trigger" disabled={disabled} aria-label={`${label}: ${value}`} aria-expanded={open} aria-controls={open ? popupId : undefined} aria-haspopup="dialog" onClick={() => {
        if (kind === "date") setMonth(readDate(value));
        setOpen(!open);
      }}>
        <span>{value}</span>{kind === "date" ? <CalendarDays size={17} aria-hidden /> : <Clock3 size={17} aria-hidden />}
      </button>
      {open && <div
        id={popupId}
        ref={popup}
        tabIndex={-1}
        role="dialog"
        aria-label={label}
        className={`promo-picker-popup ${kind === "time" ? "promo-time-popup" : ""}`}
        onMouseDown={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest("button:disabled") || !target.closest("button, select, label, input, a")) {
            e.preventDefault();
          }
        }}
      >
        {kind === "date" ? <>
          <div className="promo-calendar-head">
            <button
              type="button"
              aria-label="Tháng trước"
              disabled={prevMonthDisabled}
              onClick={() => {
                if (prevMonthDisabled) return;
                const prev = new Date(month.getFullYear(), month.getMonth() - 1, 1);
                const willDisable = !canGoToPreviousMonth(prev, minimum);
                if (willDisable) {
                  // Move focus inside the popup before React disables this button (which otherwise blurs with relatedTarget=null).
                  (nextMonthBtn.current && !nextMonthBtn.current.disabled ? nextMonthBtn.current : popup.current)?.focus();
                }
                setMonth(prev);
              }}
            ><ChevronLeft size={18} /></button>
            <b>{`Tháng ${month.getMonth() + 1}, ${month.getFullYear()}`}</b>
            <button ref={nextMonthBtn} type="button" aria-label="Tháng sau" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={18} /></button>
          </div>
          <div className="promo-calendar-grid">
            {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map(day => <span className="promo-weekday" key={day}>{day}</span>)}
            {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
            {Array.from({ length: days }, (_, i) => {
              const date = new Date(month.getFullYear(), month.getMonth(), i + 1);
              const formatted = displayDate(date);
              return <button type="button" className="promo-calendar-day" key={i} disabled={!!minimum && date < minimum} aria-label={formatted} aria-current={formatted === value ? "date" : undefined} onClick={() => choose(formatted)}>{i + 1}</button>;
            })}
          </div>
        </> : <>
          <div className="promo-time-selects">
            <label>Giờ<select aria-label={`${label} - giờ`} value={hour} onChange={e => {
              const nextHour = Number(e.target.value);
              onChange(`${pad(nextHour)}:${pad(Math.max(minute, minMinutes - nextHour * 60))}`);
            }}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h} disabled={h * 60 + 59 < minMinutes}>{pad(h)}</option>)}</select></label>
            <span>:</span>
            <label>Phút<select aria-label={`${label} - phút`} value={minute} onChange={e => onChange(`${pad(hour)}:${pad(Number(e.target.value))}`)}>{Array.from({ length: 60 }, (_, m) => <option key={m} value={m} disabled={hour * 60 + m < minMinutes}>{pad(m)}</option>)}</select></label>
          </div>
          <button type="button" className="primary" onClick={() => choose(value)}>Xong</button>
        </>}
      </div>}
    </div>
  );
}
