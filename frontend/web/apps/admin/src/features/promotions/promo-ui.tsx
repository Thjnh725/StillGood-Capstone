"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  CircleHelp,
  Clock,
  EllipsisVertical,
  Pause,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { STATUS_LABEL, type DisplayStatus } from "./voucher-utils";

// Small building blocks shared by the promotion list, detail and form. No business logic lives here.

// Status is a word AND a symbol, never colour alone: ● running, ○ not running (yet / any more), ⏸ paused, 🕒 upcoming.
export function StatusBadge({ status }: { status: DisplayStatus }) {
  const tone =
    status === "ACTIVE"
      ? "on"
      : status === "PAUSED"
        ? "paused"
        : status === "UPCOMING"
          ? "upcoming"
          : status === "EXHAUSTED"
            ? "exhausted"
            : "off";

  return (
    <span className={`promo-status ${tone}`}>
      {status === "PAUSED" ? (
        <Pause size={11} aria-hidden strokeWidth={2.5} />
      ) : status === "UPCOMING" ? (
        <Clock size={11} aria-hidden strokeWidth={2.5} />
      ) : (
        <span className="promo-dot" aria-hidden />
      )}
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

// "Used / limit" with a very light meter. The words carry the meaning; the bar is decoration (aria-hidden).
export function UsageMeter({
  used,
  held,
  total,
}: {
  used: number;
  held: number;
  total: number | null;
}) {
  const pct = total ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className="promo-usage">
      <div className="promo-usage-row">
        <b className="promo-usage-used">{used.toLocaleString("vi-VN")}</b>
        <span className="promo-usage-limit">
          {total != null ? ` / ${total.toLocaleString("vi-VN")}` : " / Vô hạn"}
        </span>
        {total != null && <span className="promo-usage-pct">({pct}%)</span>}
      </div>
      {total != null ? (
        <div className="promo-meter" aria-hidden>
          <span style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div className="promo-meter promo-meter-unlimited" aria-hidden>
          <span style={{ width: "100%" }} />
        </div>
      )}
      {held > 0 && (
        <div className="promo-muted promo-small">
          {held.toLocaleString("vi-VN")} đang giữ chỗ
        </div>
      )}
    </div>
  );
}

// Explains a column in place (hover, keyboard focus and touch all show it).
export function HelpTip({ text }: { text: string }) {
  const id = useId();
  return (
    <span className="promo-tip">
      <button
        type="button"
        className="promo-tip-btn"
        aria-label={text}
        aria-describedby={id}
      >
        <CircleHelp size={14} aria-hidden />
      </button>
      <span role="tooltip" id={id} className="promo-tip-text">
        {text}
      </span>
    </span>
  );
}

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
}

// "⋮" actions menu: opens on click, closes on outside click / Escape / choosing, arrow keys move between items.
export function KebabMenu({
  label,
  items,
}: {
  label: string;
  items: MenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (open)
      root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  function onKey(e: React.KeyboardEvent) {
    const entries = [
      ...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ??
        []),
    ];
    const at = entries.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      root.current?.querySelector<HTMLElement>(".promo-kebab-btn")?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      entries[(at + 1) % entries.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      entries[(at - 1 + entries.length) % entries.length]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className="promo-kebab" ref={root} onKeyDown={onKey}>
      <button
        type="button"
        className="promo-kebab-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <EllipsisVertical size={18} aria-hidden />
      </button>
      {open && (
        <div className="promo-menu" role="menu" id={menuId} aria-label={label}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Search box with an icon, a clear button and a short debounce so typing does not re-filter on every key.
export function SearchField({
  onSearch,
  placeholder,
  label,
}: {
  onSearch: (q: string) => void;
  placeholder: string;
  label: string;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    const t = setTimeout(() => onSearch(text), 200);
    return () => clearTimeout(t);
  }, [text, onSearch]);
  return (
    <div className="promo-search">
      <Search size={16} aria-hidden />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
      />
      {text && (
        <button
          type="button"
          className="promo-search-clear"
          aria-label="Xóa nội dung tìm kiếm"
          onClick={() => {
            setText("");
            onSearch("");
          }}
        >
          <X size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div
      className="promo-skeleton"
      role="status"
      aria-label="Đang tải danh sách khuyến mãi"
    >
      {[0, 1, 2, 3].map((i) => (
        <div className="promo-skel-row" key={i} aria-hidden>
          <span className="w-lg" />
          <span className="w-md" />
          <span className="w-md" />
          <span className="w-sm" />
          <span className="w-sm" />
          <span className="w-pill" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="promo-state" role="alert">
      <h3>Không thể tải danh sách khuyến mãi</h3>
      <p>{message}</p>
      <button type="button" className="secondary" onClick={onRetry}>
        <RefreshCw size={15} aria-hidden /> Thử lại
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action: ReactNode;
}) {
  return (
    <div className="promo-state">
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

// The admin app has no shared modal: a native <dialog> (focus trap, Escape and the backdrop come with the platform).
export function PromoModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="promo-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
    >
      <div className="promo-dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Đóng"
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  );
}
