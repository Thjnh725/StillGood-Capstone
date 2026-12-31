"use client";
import { Check, X } from "lucide-react";
import { useEffect } from "react";
import { useMarketplace } from "./marketplace-provider";

const AUTO_DISMISS_MS = 3500;

export function NoticeToast() {
  const { notice, setNotice } = useMarketplace();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);
  return (
    notice && (
      <div role="status" className="toast">
        <span className="toast-icon">
          <Check size={16} />
        </span>
        <span className="toast-text">{notice}</span>
        <button
          className="icon-button toast-close"
          aria-label="Ẩn thông báo"
          onClick={() => setNotice("")}
        >
          <X size={16} />
        </button>
      </div>
    )
  );
}
