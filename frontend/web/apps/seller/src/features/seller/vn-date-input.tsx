"use client";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { isoToVnDate, parseIsoDate, parseVnDateToIso } from "./revenue-range";

type MonthView = { year: number; month: number };

const pad2 = (n: number) => String(n).padStart(2, "0");
const dateMask = "__/__/____";
const dateSlots = [0, 1, 3, 4, 6, 7, 8, 9];
const toIso = (year: number, month0: number, day: number) =>
  `${year}-${pad2(month0 + 1)}-${pad2(day)}`;

function monthFromIso(iso?: string): MonthView {
  const parsed = iso ? parseIsoDate(iso) : null;
  if (parsed) {
    return { year: parsed.getUTCFullYear(), month: parsed.getUTCMonth() };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function shiftMonth(view: MonthView, delta: number): MonthView {
  const next = new Date(Date.UTC(view.year, view.month + delta, 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
}

function monthPrevDisabled(view: MonthView, min?: string): boolean {
  if (!min) return false;
  const lastOfPrev = new Date(Date.UTC(view.year, view.month, 0))
    .toISOString()
    .slice(0, 10);
  return lastOfPrev < min;
}

function monthNextDisabled(view: MonthView, max?: string): boolean {
  if (!max) return false;
  const firstOfNext = new Date(Date.UTC(view.year, view.month + 1, 1))
    .toISOString()
    .slice(0, 10);
  return firstOfNext > max;
}

export function VnDateInput({
  id,
  value,
  onChange,
  label,
  min,
  max,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  label: string;
  min?: string;
  max?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const [prevValue, setPrevValue] = useState(value);
  const [draft, setDraft] = useState(() => isoToVnDate(value));
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [month, setMonth] = useState<MonthView>(() => monthFromIso(value || max || min));

  if (value !== prevValue) {
    setPrevValue(value);
    if (value) {
      setDraft(isoToVnDate(value));
    }
  }

  const root = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const prevMonthBtn = useRef<HTMLButtonElement>(null);
  const nextMonthBtn = useRef<HTMLButtonElement>(null);
  const pointerInside = useRef(false);
  const popupId = useId();
  const formatError = touched && /\d/.test(draft) && !parseVnDateToIso(draft);
  useEffect(() => {
    inputRef.current?.setCustomValidity(/\d/.test(draft) && !parseVnDateToIso(draft)
      ? "Ngày không hợp lệ. Vui lòng nhập theo định dạng dd/mm/yyyy." : "");
  }, [draft]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    popup.current
      ?.querySelector<HTMLElement>(
        '[aria-current="date"]:not(:disabled), .vn-calendar-day:not(:disabled), [aria-label="Tháng trước"]:not(:disabled), [aria-label="Tháng sau"]:not(:disabled)',
      )
      ?.focus();
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  function commitText(rawText: string) {
    setTouched(true);
    const trimmed = rawText.trim();
    if (!/\d/.test(trimmed)) {
      setDraft("");
      if (value !== "") onChange("");
      return;
    }
    const iso = parseVnDateToIso(trimmed);
    if (iso) {
      const normalized = isoToVnDate(iso);
      setDraft(normalized);
      if (iso !== value) onChange(iso);
    } else if (value !== "") {
      onChange("");
    }
  }

  function handleTextChange(rawText: string) {
    const parsed = parseVnDateToIso(rawText);
    const digits = rawText.replace(/\D/g, "").slice(0, 8);
    const slots = dateMask.split("");
    [...digits].forEach((digit, index) => { slots[dateSlots[index]] = digit; });
    const cleaned = parsed ? isoToVnDate(parsed) : slots.join("");
    setDraft(cleaned);
    if (!digits) {
      if (value !== "") onChange("");
      return;
    }
    const iso = parseVnDateToIso(cleaned);
    if (iso && iso !== value) {
      onChange(iso);
    } else if (!iso && value !== "") {
      onChange("");
    }
  }

  function editMask(key: string, start: number, end: number) {
    const chars = (draft || dateMask).split("");
    dateSlots.filter((slot) => slot >= start && slot < end).forEach((slot) => { chars[slot] = "_"; });
    let caret = start;
    if (/^\d$/.test(key)) {
      const slot = dateSlots.find((slot) => slot >= start);
      if (slot !== undefined) {
        chars[slot] = key;
        caret = dateSlots.find((next) => next > slot) ?? 10;
      }
    } else if (start === end) {
      const slot = key === "Backspace"
        ? [...dateSlots].reverse().find((slot) => slot < start)
        : dateSlots.find((slot) => slot >= start);
      if (slot !== undefined) { chars[slot] = "_"; caret = slot; }
    }
    const next = chars.join("");
    setDraft(next);
    const iso = parseVnDateToIso(next) || "";
    if (iso !== value) onChange(iso);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(caret, caret));
  }

  function pickDay(iso: string) {
    setDraft(isoToVnDate(iso));
    onChange(iso);
    setOpen(false);
    inputRef.current?.focus();
  }

  const firstWeekday =
    (new Date(Date.UTC(month.year, month.month, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(
    Date.UTC(month.year, month.month + 1, 0),
  ).getUTCDate();
  const prevDisabled = monthPrevDisabled(month, min);
  const nextDisabled = monthNextDisabled(month, max);

  return (
    <div
      className="vn-date"
      ref={root}
      onPointerDownCapture={() => {
        pointerInside.current = true;
        setTimeout(() => {
          pointerInside.current = false;
        }, 0);
      }}
      onBlur={(e) => {
        if (
          e.relatedTarget instanceof Node &&
          e.currentTarget.contains(e.relatedTarget)
        ) {
          return;
        }
        if (e.relatedTarget === null && pointerInside.current) return;
        setOpen(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <div className="vn-date-control">
        <input
          id={id}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          placeholder={dateMask}
          maxLength={10}
          value={draft || dateMask}
          aria-label={`${label} (dd/mm/yyyy)`}
          aria-invalid={ariaInvalid || formatError || undefined}
          aria-describedby={ariaDescribedBy}
          onChange={(e) => handleTextChange(e.target.value)}
          onFocus={(e) => {
            const firstEmpty = (draft || dateMask).indexOf("_");
            if (firstEmpty >= 0) e.currentTarget.setSelectionRange(firstEmpty, firstEmpty);
          }}
          onPaste={(e) => {
            e.preventDefault();
            handleTextChange(e.clipboardData.getData("text"));
          }}
          onBlur={() => commitText(draft)}
          onInvalid={(e) => { e.preventDefault(); setTouched(true); }}
          onKeyDown={(e) => {
            if (!e.ctrlKey && !e.metaKey && !e.altKey && (/^\d$/.test(e.key) || e.key === "Backspace" || e.key === "Delete")) {
              e.preventDefault();
              editMask(e.key, e.currentTarget.selectionStart ?? 0, e.currentTarget.selectionEnd ?? 0);
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              commitText(draft);
            } else if (e.key === "ArrowDown" && !open) {
              e.preventDefault();
              setMonth(monthFromIso(value || max || min));
              setOpen(true);
            }
          }}
        />
        <button
          ref={trigger}
          type="button"
          className="vn-date-btn"
          aria-label={`Chọn ${label} từ lịch`}
          aria-expanded={open}
          aria-controls={open ? popupId : undefined}
          aria-haspopup="dialog"
          onClick={() => {
            if (!open) setMonth(monthFromIso(value || max || min));
            setOpen((cur) => !cur);
          }}
        >
          <CalendarDays size={17} aria-hidden="true" />
        </button>
      </div>
      {formatError && <span className="field-error" role="alert">Ngày không hợp lệ. Vui lòng nhập theo định dạng dd/mm/yyyy.</span>}
      {open && (
        <div
          id={popupId}
          ref={popup}
          tabIndex={-1}
          role="dialog"
          aria-label={label}
          className="vn-date-popup"
          onMouseDown={(e) => {
            const target = e.target as HTMLElement;
            if (
              target.closest("button:disabled") ||
              !target.closest("button, a, input, select, label")
            ) {
              e.preventDefault();
            }
          }}
        >
          <div className="vn-calendar-head">
            <button
              ref={prevMonthBtn}
              type="button"
              aria-label="Tháng trước"
              disabled={prevDisabled}
              onClick={() => {
                const prev = shiftMonth(month, -1);
                if (monthPrevDisabled(prev, min)) {
                  const fallback =
                    nextMonthBtn.current && !monthNextDisabled(prev, max)
                      ? nextMonthBtn.current
                      : popup.current;
                  fallback?.focus();
                }
                setMonth(prev);
              }}
            >
              <ChevronLeft size={18} />
            </button>
            <b>{`Tháng ${month.month + 1}, ${month.year}`}</b>
            <button
              ref={nextMonthBtn}
              type="button"
              aria-label="Tháng sau"
              disabled={nextDisabled}
              onClick={() => {
                const next = shiftMonth(month, 1);
                if (monthNextDisabled(next, max)) {
                  const fallback =
                    prevMonthBtn.current && !monthPrevDisabled(next, min)
                      ? prevMonthBtn.current
                      : popup.current;
                  fallback?.focus();
                }
                setMonth(next);
              }}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="vn-calendar-grid">
            {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) => (
              <span className="vn-weekday" key={day}>
                {day}
              </span>
            ))}
            {Array.from({ length: firstWeekday }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const iso = toIso(month.year, month.month, i + 1);
              const disabled = Boolean((min && iso < min) || (max && iso > max));
              return (
                <button
                  type="button"
                  key={iso}
                  className="vn-calendar-day"
                  disabled={disabled}
                  aria-label={isoToVnDate(iso)}
                  aria-current={iso === value ? "date" : undefined}
                  onClick={() => pickDay(iso)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
