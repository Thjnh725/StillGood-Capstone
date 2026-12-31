"use client";
import { TriangleAlert, X } from "lucide-react";
import { useMarketplace } from "../../features/shared/marketplace-provider";

export function ErrorBanner() {
  const { error, setError } = useMarketplace();
  return (
    error && (
      <div
        key={error}
        role="alert"
        aria-atomic="true"
        className="error-banner floating-error"
      >
        <span className="banner-icon">
          <TriangleAlert size={18} aria-hidden="true" />
        </span>
        <span className="banner-copy">
          <strong className="banner-title">Thao tác chưa thành công</strong>
          <span className="banner-text">{error}</span>
        </span>
        <button
          type="button"
          className="icon-button banner-close"
          aria-label="Ẩn lỗi"
          onClick={() => setError("")}
        >
          <X size={16} />
        </button>
      </div>
    )
  );
}
