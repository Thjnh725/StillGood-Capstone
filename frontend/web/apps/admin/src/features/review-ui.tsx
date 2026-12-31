import { ValidatedForm } from "../components/validated-form";
import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { label } from "@stillgood/shared/api";

const tone: Record<string, string> = {
  APPROVED: "ok",
  REJECTED: "bad",
  REQUIRES_UPDATE: "info",
  IN_REVIEW: "info",
  AWAITING_SELLER: "info",
  APPEALED: "bad",
  ACCEPTED: "ok",
  RESOLVING: "info",
  RESOLVED: "ok",
  CLOSED: "neutral",
};

export function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`badge ${tone[value] ?? "pending"}`}>
      {label[value] || value || "Chờ duyệt"}
    </span>
  );
}

export function LoadingState({
  variant = "cards",
}: {
  variant?: "cards" | "table" | "detail";
}) {
  return (
    <div
      className={`admin-loading-skeleton admin-loading-${variant}`}
      role="status"
      aria-label="Đang tải dữ liệu"
    >
      <div aria-hidden="true">
        {Array.from(
          { length: variant === "detail" ? 1 : variant === "table" ? 6 : 3 },
          (_, i) => (
            <div className="admin-loading-row" key={i}>
              <span className="admin-loading-block admin-loading-avatar" />
              <div className="admin-loading-copy">
                <span className="admin-loading-block" />
                <span className="admin-loading-block" />
                <span className="admin-loading-block" />
              </div>
              <span className="admin-loading-block admin-loading-action" />
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <div className="state">
      <Inbox size={32} />
      <b>{title}</b>
      <span>{detail}</span>
    </div>
  );
}

export function KeyValues({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="kv">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DecisionForm({
  busy,
  defaultValue,
  onSubmit,
}: {
  busy: boolean;
  defaultValue?: string;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const initial = ["APPROVED", "REJECTED", "REQUIRES_UPDATE"].includes(
    defaultValue || "",
  )
    ? defaultValue
    : "APPROVED";
  return (
    <ValidatedForm className="decision-form" onSubmit={onSubmit}>
      <label className="field">
        Quyết định
        <select name="decision" defaultValue={initial} required>
          <option value="APPROVED">Phê duyệt</option>
          <option value="REJECTED">Từ chối</option>
          <option value="REQUIRES_UPDATE">Yêu cầu bổ sung</option>
        </select>
      </label>
      <label className="field">
        Lý do xét duyệt
        <textarea name="reason" maxLength={500} placeholder="Nhập lý do từ chối hoặc nội dung cần bổ sung…" />
        <small className="decision-reason-hint">Bắt buộc khi từ chối hoặc yêu cầu bổ sung.</small>
      </label>
      <div className="actions">
        <button className="primary" disabled={busy}>
          {defaultValue === "APPROVED"
            ? "Cập nhật quyết định"
            : "Lưu quyết định"}
        </button>
      </div>
    </ValidatedForm>
  );
}
