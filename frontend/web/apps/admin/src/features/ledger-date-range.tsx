import { useEffect, useRef } from "react";
import { CalendarDays } from "lucide-react";

const display = (value: string) => value ? value.split("-").reverse().join("/") : "";
export function LedgerDateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) root.current?.removeAttribute("open"); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  return <details className="cashflow-date-range" ref={root} onKeyDown={event => { if (event.key === "Escape") { root.current?.removeAttribute("open"); root.current?.querySelector("summary")?.focus(); } }}>
    <summary><span>{from || to ? `${display(from) || "Từ ngày"} → ${display(to) || "Đến ngày"}` : "Khoảng thời gian"}</span><CalendarDays size={16} aria-hidden /></summary>
    <div className="cashflow-date-popup">
      {(["from", "to"] as const).map(side => <label key={side}>{side === "from" ? "Từ ngày" : "Đến ngày"}<span className="cashflow-date-control"><span>{display(side === "from" ? from : to) || "Chọn ngày"}</span><CalendarDays size={16} aria-hidden /><input type="date" aria-label={side === "from" ? "Chọn ngày bắt đầu" : "Chọn ngày kết thúc"} value={side === "from" ? from : to} min={side === "to" ? from || undefined : undefined} max={side === "from" ? to || undefined : undefined} onClick={event => { event.currentTarget.showPicker?.(); }} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.currentTarget.showPicker?.(); } else if (!["Tab", "Escape"].includes(event.key)) event.preventDefault(); }} onChange={event => onChange(side === "from" ? event.target.value : from, side === "to" ? event.target.value : to)} /></span></label>)}
      <button type="button" className="secondary" onClick={() => root.current?.removeAttribute("open")}>Xong</button>
    </div>
  </details>;
}
