"use client";
import { Bell } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { focusComplaint } from "../feedback/complaint-focus";
import { useMarketplace } from "../shared/marketplace-provider";
import { useNotifications, type AppNotification } from "./use-notifications";
import { notificationTarget } from "./notification-target";

function timeAgo(iso: string) {
  const when = new Date(iso.endsWith("Z") ? iso : `${iso}Z`).getTime();
  if (!when) return "";
  const minutes = Math.max(0, Math.round((Date.now() - when) / 60000));
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return new Date(when).toLocaleDateString("vi-VN");
}

export function NotificationBell() {
  const { session, setNotice, router } = useMarketplace();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const enabled = session?.role === "Buyer";
  const { items, unread, error, markRead, markAllRead } = useNotifications({
    enabled,
    sessionKey: session?.accessToken ?? "",
    onIncoming: (item) => setNotice(`${item.tieuDe}. ${item.noiDung}`),
  });

  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  if (!enabled) return null;

  function openItem(item: AppNotification) {
    void markRead(item);
    setOpen(false);
    const target = notificationTarget(item);
    if (target.complaintId) focusComplaint(target.complaintId);
    if (target.href) router.push(target.href);
  }

  return (
    <div className="notify-wrap" ref={wrapRef}>
      <button
        className="icon-button notify-button"
        aria-label={`Thông báo${unread ? `, ${unread} chưa đọc` : ""}`}
        aria-expanded={open}
        onClick={() => {
          if (!open) window.dispatchEvent(new Event("stillgood:refresh-notifications"));
          setOpen((v) => !v);
        }}
      >
        <Bell size={20} />
        {unread > 0 && (
          <span className="notify-badge">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>
      {open && (
        <div className="notify-panel" role="dialog" aria-label="Thông báo">
          <div className="notify-head">
            <b>Thông báo</b>
            {unread > 0 && (
              <button className="text-button" onClick={() => void markAllRead()}>
                Đọc tất cả
              </button>
            )}
          </div>
          {error && <p className="notify-empty" role="alert">{error} <button type="button" className="text-button" onClick={() => window.dispatchEvent(new Event("stillgood:refresh-notifications"))}>Thử lại</button></p>}
          {!error && items.length === 0 && <p className="notify-empty">Chưa có thông báo nào.</p>}
          <ul className="notify-list">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  className={item.daDoc ? "notify-item" : "notify-item unread"}
                  onClick={() => openItem(item)}
                >
                  <span className="notify-title">{item.tieuDe}</span>
                  <span className="notify-body">{item.noiDung}</span>
                  <span className="notify-time">{timeAgo(item.thoiGian)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
