"use client";
import { TriangleAlert, WifiOff, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useMarketplace } from "../../features/shared/marketplace-provider";

const NETWORK = /không kết nối|failed to fetch|network|cors|timeout/i;

export function ErrorBanner() {
  const { error, catalogError, setError, setCatalogError } = useMarketplace();
  const path = usePathname() || "/";
  const message = (path.startsWith("/dang-nhap") ? "" : error) || catalogError;
  if (!message) return null;
  const offline = NETWORK.test(message);
  const missingProduct = /^product not found\.?$/i.test(message.trim());
  const Icon = offline ? WifiOff : TriangleAlert;
  const dismiss = () => {
    setError("");
    setCatalogError("");
  };
  return (
    <div
      key={message}
      role="alert"
      aria-atomic="true"
      className="error-banner floating-error"
    >
      <span className="banner-icon">
        <Icon size={20} aria-hidden="true" />
      </span>
      <span className="banner-copy">
        <strong className="banner-title">
          {offline
            ? "Không thể kết nối"
            : missingProduct
              ? "Không tìm thấy sản phẩm"
              : "Thao tác chưa thành công"}
        </strong>
        <span className="banner-text">
          {offline
            ? "Kiểm tra kết nối mạng rồi thử lại nhé."
            : missingProduct
              ? "Sản phẩm hiện không khả dụng. Bạn vui lòng chọn sản phẩm khác."
              : message}
        </span>
      </span>
      {offline && (
        <button
          type="button"
          className="banner-action"
          onClick={() => window.location.reload()}
        >
          Thử lại
        </button>
      )}
      <button
        type="button"
        className="icon-button banner-close"
        aria-label="Ẩn thông báo lỗi"
        onClick={dismiss}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
