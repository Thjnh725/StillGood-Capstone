import { Info } from "lucide-react";
import { isUnderSevenDays } from "../../lib/expiry";

// Business policy of StillGood for near-expiry goods (not a statement of law).
export const NEAR_EXPIRY_NOTICE = "Sản phẩm còn hạn sử dụng dưới 7 ngày: Chỉ hỗ trợ hoàn tiền, không hỗ trợ đổi trả.";

/** Shown only for a lot with under 7 days left; nothing is rendered when the date is missing or 7+ days away. */
export function NearExpiryNotice({ expiry, className = "" }: { expiry: string | undefined; className?: string }) {
  if (!isUnderSevenDays(expiry)) return null;
  return (
    <p
      className={`near-expiry-note ${className}`.trim()}
      role="note"
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: "8px",
        margin: "12px 0 16px",
        color: "var(--color-text-muted, #4b5563)",
        fontFamily: "var(--font-body), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        fontSize: "13.5px",
        fontWeight: 500,
        lineHeight: 1.5,
      }}
    >
      <Info size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: "2px", color: "var(--color-text-muted, #6b7280)" }} />
      <span>{NEAR_EXPIRY_NOTICE}</span>
    </p>
  );
}
