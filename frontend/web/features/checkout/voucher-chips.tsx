"use client";
import { voucherExpiryGroups, voucherExpiryLabel } from "../../lib/voucher-expiry";
import { useState } from "react";
import { money, num, str, type Raw } from "../../lib/api";

const SHOWN = 3;

// A server failure ("Lỗi xử lý. Kiểm tra log máy chủ.") is a message for developers; the buyer gets a plain one.
export function voucherErrorText(e: unknown) {
  const message = e instanceof Error ? e.message : "";
  return !message || /log máy chủ|Hệ thống đang bận|Failed to fetch|NetworkError/i.test(message) ? "Không kiểm tra được mã lúc này. Vui lòng thử lại." : message;
}

// Suggested codes. Only a few are shown up front (usable ones first) so a store with many vouchers cannot
// push the rest of the checkout off the screen; the rest are one click away.
export function VoucherChips({ available, selected, onPick }: { available: Raw[]; selected: string; onPick: (code: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  if (!available.length) return null;
  const ordered = [...available].sort((a, b) => Number(b.duDieuKien === true) - Number(a.duDieuKien === true));
  const visible = expanded ? ordered : ordered.slice(0, SHOWN);
  return (
    <div className="co-voucher-list">
      {visible.map((v) => {
        const ma = str(v.ma);
        const eligible = v.duDieuKien === true;
        return (
          <button
            type="button"
            key={num(v.maKhuyenMai)}
            className={`secondary co-voucher-chip${selected === ma ? " selected" : ""}`}
            disabled={!eligible}
            onClick={() => onPick(ma)}
          >
            {ma} · {v.loaiGiam === "PHAN_TRAM" ? `${num(v.giaTri)}%` : money(num(v.giaTri))}
            {voucherExpiryGroups(v.nhomHanSuDung).length > 0 && ` · ${voucherExpiryLabel(v.nhomHanSuDung)}`}
            {!eligible && ` (đơn từ ${money(num(v.donToiThieu))})`}
          </button>
        );
      })}
      {ordered.length > SHOWN && (
        <button type="button" className="text-button co-voucher-more" onClick={() => setExpanded((e) => !e)}>
          {expanded ? "Thu gọn" : `Xem thêm ${ordered.length - SHOWN} mã`}
        </button>
      )}
    </div>
  );
}
