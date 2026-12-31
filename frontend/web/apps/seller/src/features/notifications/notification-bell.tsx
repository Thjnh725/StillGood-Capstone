"use client";
import { ArrowRight, Bell } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSellerNotifications } from "./seller-notifications-context";
import { NotificationRow } from "./notification-row";

export function NotificationBell() {
  const notifications = useSellerNotifications();
  const { items, unread, loading, error, pending, refresh, openAll, openItem } = notifications;
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = () => { setOpen(false); trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const position = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(400, window.innerWidth - 32);
      setCoords({ top: rect.bottom + 8, left: Math.max(16, Math.min(rect.right - width, window.innerWidth - width - 16)) });
    };
    const outside = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); close(); } };
    const focusOutside = (event: FocusEvent) => { if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false); };
    position(); panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); document.addEventListener("focusin", focusOutside);
    window.addEventListener("resize", position); window.addEventListener("scroll", position, true);
    void refresh();
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); document.removeEventListener("focusin", focusOutside); window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true); };
  }, [open, refresh]);
  const all = () => { setOpen(false); openAll(); };
  return <div className="notify-wrap">
    <button type="button" ref={trigger} className="secondary notify-button" aria-label={`Thông báo${unread ? `, ${unread} chưa đọc` : ""}`} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined} onClick={() => setOpen(v => !v)}><Bell size={18} aria-hidden />{unread > 0 && <span className="notify-badge">{unread > 99 ? "99+" : unread}</span>}</button>
    {open && createPortal(<div id={id} ref={panel} className="notify-panel sn-dropdown" role="dialog" aria-label="Thông báo mới nhất" style={coords}>
      <div className="notify-head"><b>Thông báo</b><button type="button" className="sn-text-button" onClick={all}>Xem tất cả</button></div>
      {error && <div className="sn-error" role="alert">{error}<button type="button" onClick={() => void refresh()}>Thử lại</button></div>}
      {loading ? <p className="notify-empty" role="status">Đang tải thông báo…</p> : !items.length && !error ? <p className="notify-empty">Chưa có thông báo nào.</p> : <ul className="notify-list">{items.slice(0, 5).map(item => <li key={item.id}><NotificationRow item={item} disabled={pending} onOpen={async value => { if (await openItem(value)) setOpen(false); }} /></li>)}</ul>}
      <button type="button" className="sn-dropdown-footer" onClick={all}>Xem tất cả thông báo<ArrowRight size={15} aria-hidden /></button>
    </div>, document.body)}
  </div>;
}
