"use client";

import "./pagination.css";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

export interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  unit?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  compact?: boolean;
}

export function getPageNumbers(
  current: number,
  total: number,
): (number | string)[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, "...", total];
  }
  if (current >= total - 3) {
    return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "...", current - 1, current, current + 1, "...", total];
}

export function Pagination({
  currentPage,
  totalItems,
  pageSize,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  unit = "kết quả",
  disabled = false,
  className = "",
  ariaLabel,
  compact = false,
}: PaginationProps) {
  currentPage = Math.max(
    1,
    Math.min(currentPage, Math.max(1, Math.ceil(totalItems / pageSize))),
  );
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= 0) return null;

  const resolvedOptions =
    pageSizeOptions && pageSizeOptions.length > 0
      ? pageSizeOptions
      : [pageSize];

  return (
    <nav
      className={`sg-pagination ${compact ? "compact" : ""} ${className}`}
      aria-label={ariaLabel || `Phân trang ${unit}`}
    >
      <div className="pagination-info-group">
        <span className="pagination-size-prefix">Hiển thị</span>
        <div className="pagination-size-select-wrap">
          <select
            className="pagination-size-select"
            value={pageSize}
            onChange={(e) => onPageSizeChange?.(Number(e.target.value))}
            disabled={!onPageSizeChange || disabled}
            aria-label={`Số ${unit} mỗi trang`}
          >
            {resolvedOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <span className="pagination-size-suffix">/ trang</span>
        <span className="pagination-divider" aria-hidden="true" />
        <span className="pagination-count-label">
          Tổng <b>{totalItems.toLocaleString("vi-VN")}</b> {unit}
        </span>
      </div>

      <div className="pagination-controls">
        <button
          type="button"
          className="pagination-btn icon-btn"
          disabled={currentPage <= 1 || disabled}
          onClick={() => onPageChange(1)}
          title="Trang đầu"
          aria-label="Trang đầu"
        >
          <ChevronsLeft size={16} />
        </button>
        <button
          type="button"
          className="pagination-btn icon-btn"
          disabled={currentPage <= 1 || disabled}
          onClick={() => onPageChange(currentPage - 1)}
          title="Trang trước"
          aria-label="Trang trước"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="pagination-pages">
          {getPageNumbers(currentPage, totalPages).map((p, idx) =>
            typeof p === "number" ? (
              <button
                key={p}
                type="button"
                className={`pagination-page-btn ${p === currentPage ? "active" : ""}`}
                aria-current={p === currentPage ? "page" : undefined}
                disabled={disabled}
                onClick={() => onPageChange(p)}
              >
                {p}
              </button>
            ) : (
              <span key={`ellipsis-${idx}`} className="pagination-ellipsis">
                …
              </span>
            ),
          )}
        </div>

        <button
          type="button"
          className="pagination-btn icon-btn"
          disabled={currentPage >= totalPages || disabled}
          onClick={() => onPageChange(currentPage + 1)}
          title="Trang sau"
          aria-label="Trang sau"
        >
          <ChevronRight size={16} />
        </button>
        <button
          type="button"
          className="pagination-btn icon-btn"
          disabled={currentPage >= totalPages || disabled}
          onClick={() => onPageChange(totalPages)}
          title="Trang cuối"
          aria-label="Trang cuối"
        >
          <ChevronsRight size={16} />
        </button>
      </div>
    </nav>
  );
}
