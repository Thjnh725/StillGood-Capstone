import { CalendarDays } from "lucide-react";
import "./vn-date-field.css";

/** Keep ISO values for the API while displaying a fixed Vietnamese date format. */
export function VnDateField({ value, onChange, label, min, max, className = "" }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  min?: string;
  max?: string;
  className?: string;
}) {
  const formatted = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value.split("-").reverse().join("/") : "dd/mm/yyyy";
  return <span className={`sg-vn-date ${className}`}>
    <span aria-hidden="true">{formatted}</span>
    <CalendarDays size={18} aria-hidden="true" />
    <input type="date" lang="vi" value={value} min={min} max={max}
      aria-label={`${label} (dd/mm/yyyy)`}
      onChange={(event) => onChange(event.target.value)}
      onClick={(event) => {
        try { event.currentTarget.showPicker?.(); } catch { /* Keep native date interaction available. */ }
      }} />
  </span>;
}
