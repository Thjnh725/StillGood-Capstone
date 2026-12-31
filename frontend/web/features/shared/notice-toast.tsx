"use client";
import { X } from "lucide-react";
import { useEffect, type CSSProperties } from "react";
import { useMarketplace } from "./marketplace-provider";
import { resolveNotice } from "./notice-presets";

const AUTO_DISMISS_MS = 1400;

export function NoticeToast() {
  const { notice, setNotice } = useMarketplace();
  const { title, icon: Icon, tone } = resolveNotice(notice);
  const isError = tone === "error";
  const duration = isError ? 7000 : AUTO_DISMISS_MS;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), duration);
    return () => clearTimeout(timer);
  }, [notice, setNotice, duration]);
  if (!notice) return null;
  return (
    <div
      key={notice}
      role={isError ? "alert" : "status"}
      className={`toast ${isError ? "toast-error floating-error" : "toast-success"}`}
      style={{ "--toast-duration": `${duration}ms` } as CSSProperties}
    >
      <span className="toast-icon">
        <Icon size={30} strokeWidth={2.25} />
      </span>
      <span className="toast-body">
        <strong className="toast-title">{title}</strong>
        <span className="toast-text">{notice}</span>
      </span>
      <button
        className="icon-button toast-close"
        aria-label="Ẩn thông báo"
        onClick={() => setNotice("")}
      >
        <X size={16} />
      </button>
      <span className="toast-progress" aria-hidden="true" />
    </div>
  );
}
