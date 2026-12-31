import { Pagination } from "../../../../packages/shared/pagination";
import { useId, useMemo, useState } from "react";
import { ChevronDown, Search, Store, X } from "lucide-react";
import { money, type Raw } from "@stillgood/shared/api";
import {
  calculateBalanceRatio,
  filterAndSortStores,
  hasActivity,
  parseStore,
  type ActivityFilter,
  type SortOption,
  type StoreFinanceItem,
} from "./store-finance-utils";
import "./store-finance.css";

const PAGE_SIZE = 10;

export interface StoreFinanceSectionProps {
  rawStores: Raw[];
  onViewStoreFinance?: (storeId: number) => void;
}

export function StoreFinanceSection({
  rawStores,
  onViewStoreFinance,
}: StoreFinanceSectionProps) {
  const searchId = useId();
  const filterId = useId();
  const sortId = useId();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ActivityFilter>("active");
  const [sort, setSort] = useState<SortOption>("gmv");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Parse all raw store objects into typed records
  const allStores = useMemo(() => rawStores.map(parseStore), [rawStores]);

  // Metric counts for filter dropdown labels
  const totalCount = allStores.length;
  const activeCount = useMemo(
    () => allStores.filter(hasActivity).length,
    [allStores]
  );
  const zeroCount = totalCount - activeCount;

  // Filtered and sorted stores
  const filteredStores = useMemo(
    () => filterAndSortStores(allStores, search, filter, sort),
    [allStores, search, filter, sort]
  );

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredStores.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedStores = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredStores.slice(start, start + PAGE_SIZE);
  }, [filteredStores, currentPage]);

  const toggleExpand = (id: number) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const handleResetFilters = () => {
    setSearch("");
    setFilter("all");
    setPage(1);
  };

  return (
    <div className="store-finance-panel">
      {/* Section Header */}
      <div className="store-finance-head">
        <div>
          <div className="store-finance-title-row">
            <h2>Tài chính theo cửa hàng</h2>
            <span className="store-finance-badge">30 ngày qua</span>
          </div>
          <p className="small">
            Tổng hợp doanh số, phí nền tảng, hoàn trừ và trạng thái số dư ví theo từng cửa hàng.
          </p>
        </div>
        <div className="store-finance-head-meta">
          <span>
            <b>{activeCount}</b> có phát sinh / <b>{totalCount}</b> cửa hàng đã duyệt
          </span>
        </div>
      </div>

      {/* Toolbar: Search, Activity Filter, Sort */}
      <div className="store-finance-toolbar">
        {/* Search */}
        <div className="store-finance-search-box">
          <Search size={16} className="store-finance-search-icon" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            className="store-finance-search-input"
            placeholder="Tìm cửa hàng theo tên hoặc mã..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          {search && (
            <button
              type="button"
              className="store-finance-search-clear"
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              aria-label="Xóa tìm kiếm"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Filters and Sort */}
        <div className="store-finance-controls-right">
          {/* Activity Filter: [Có phát sinh ▼] */}
          <div className="store-finance-select-wrapper">
            <label htmlFor={filterId} className="sr-only">
              Lọc theo trạng thái phát sinh giao dịch
            </label>
            <select
              id={filterId}
              className="store-finance-select"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as ActivityFilter);
                setPage(1);
              }}
            >
              <option value="active">Có phát sinh ({activeCount})</option>
              <option value="all">Tất cả ({totalCount})</option>
              <option value="zero">Không phát sinh ({zeroCount})</option>
            </select>
            <ChevronDown size={14} className="store-finance-select-arrow" aria-hidden="true" />
          </div>

          {/* Sort: [Sắp xếp: GMV cao nhất ▼] */}
          <div className="store-finance-select-wrapper">
            <label htmlFor={sortId} className="sr-only">
              Sắp xếp danh sách cửa hàng
            </label>
            <select
              id={sortId}
              className="store-finance-select"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as SortOption);
                setPage(1);
              }}
            >
              <option value="gmv">Sắp xếp: GMV cao nhất</option>
              <option value="orders">Sắp xếp: Nhiều đơn nhất</option>
              <option value="available">Sắp xếp: Số dư khả dụng cao nhất</option>
              <option value="holding">Sắp xếp: Đang giữ cao nhất</option>
              <option value="name">Sắp xếp: Tên cửa hàng A–Z</option>
            </select>
            <ChevronDown size={14} className="store-finance-select-arrow" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Store list or Empty State */}
      {paginatedStores.length === 0 ? (
        <div className="store-finance-empty">
          <p>
            {search
              ? `Không tìm thấy cửa hàng nào khớp với "${search}".`
              : filter === "active"
                ? "Chưa có cửa hàng nào phát sinh giao dịch trong 30 ngày qua."
                : "Không có cửa hàng nào trong danh sách."}
          </p>
          {(search || filter !== "all") && (
            <button
              type="button"
              className="store-finance-reset-btn"
              onClick={handleResetFilters}
            >
              Xem tất cả cửa hàng
            </button>
          )}
        </div>
      ) : (
        <ul className="store-finance-list" role="list">
          {paginatedStores.map((s) => {
            const isExpanded = expandedId === s.maCuaHang;
            const ratio = calculateBalanceRatio(s.soDuKhaDung, s.soDuTamGiu);

            return (
              <li
                key={s.maCuaHang}
                className={`store-finance-item ${isExpanded ? "item-expanded" : ""}`}
              >
                {/* Store Summary Row */}
                <div
                  role="button"
                  tabIndex={0}
                  className={`store-summary-row ${isExpanded ? "expanded" : ""}`}
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpand(s.maCuaHang)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleExpand(s.maCuaHang);
                    }
                  }}
                >
                  {/* Left: Icon & Store Info */}
                  <div className="store-info-col">
                    <span className="store-avatar-icon" aria-hidden="true">
                      <Store size={18} />
                    </span>
                    <div className="store-names-block">
                      <b className="store-name-text">
                        {s.tenCuaHang}
                      </b>
                      <span className="store-submeta">
                        {s.soDon30Ngay.toLocaleString("vi-VN")} đơn · GMV {money(s.gmv30Ngay)}
                      </span>
                    </div>
                  </div>

                  {/* Middle / Right: Balances, Visual ratio bar & Chevron */}
                  <div className="store-balance-preview">
                    {/* Visual indicator (Khả dụng / Đang giữ) */}
                    {ratio.total > 0 && (
                      <div
                        className="store-balance-ratio-bar"
                        title={`Khả dụng: ${ratio.availablePct}% (${money(s.soDuKhaDung)}) · Đang giữ: ${ratio.holdingPct}% (${money(s.soDuTamGiu)})`}
                        aria-label={`Tỷ lệ số dư ví: Khả dụng ${ratio.availablePct}%, Đang giữ ${ratio.holdingPct}%`}
                      >
                        <span
                          className="ratio-fill-available"
                          style={{ width: `${ratio.availablePct}%` }}
                        />
                        <span
                          className="ratio-fill-holding"
                          style={{ width: `${ratio.holdingPct}%` }}
                        />
                      </div>
                    )}

                    {/* Balances */}
                    <div className="store-balance-kpis">
                      <div className="store-balance-kpi available">
                        <span className="balance-label">Khả dụng</span>
                        <b className="balance-val">{money(s.soDuKhaDung)}</b>
                      </div>
                      <div className="store-balance-kpi holding">
                        <span className="balance-label">Đang giữ</span>
                        <b className="balance-val">{money(s.soDuTamGiu)}</b>
                      </div>
                    </div>

                    {/* Chevron */}
                    <span
                      className={`store-chevron-wrap ${isExpanded ? "open" : ""}`}
                      aria-hidden="true"
                    >
                      <ChevronDown size={18} />
                    </span>
                  </div>
                </div>

                {/* Expanded Detail Panel */}
                {isExpanded && (
                  <div
                    className="store-expanded-panel"
                    role="region"
                    aria-label={`Chi tiết tài chính ${s.tenCuaHang}`}
                  >
                    {/* Header */}
                    <div className="store-expanded-head">
                      <div>
                        <h3 className="store-expanded-title">{s.tenCuaHang}</h3>
                        <p>Tài chính 30 ngày gần nhất</p>
                      </div>
                      <button
                        type="button"
                        className="store-expanded-close"
                        aria-label="Đóng chi tiết"
                        onClick={() => toggleExpand(s.maCuaHang)}
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {/* Single 6 KPI summary surface */}
                    <div className="store-kpi-surface">
                      <div className="store-kpi-item">
                        <span className="store-kpi-label">GMV</span>
                        <b className="store-kpi-val kpi-neutral">
                          {money(s.gmv30Ngay)}
                        </b>
                      </div>
                      <div className="store-kpi-item">
                        <span className="store-kpi-label">Đơn hoàn thành</span>
                        <b className="store-kpi-val kpi-neutral">
                          {s.soDon30Ngay.toLocaleString("vi-VN")}
                        </b>
                      </div>
                      <div className="store-kpi-item">
                        <span className="store-kpi-label">Phí nền tảng</span>
                        <b className="store-kpi-val kpi-neutral">
                          {money(s.hoaHong30Ngay)}
                        </b>
                      </div>
                      <div className="store-kpi-item">
                        <span className="store-kpi-label">Hoàn trừ</span>
                        <b
                          className={`store-kpi-val ${s.hoanTru30Ngay > 0 ? "kpi-warning" : "kpi-muted"}`}
                        >
                          {money(s.hoanTru30Ngay)}
                        </b>
                      </div>
                      <div className="store-kpi-item">
                        <span className="store-kpi-label">Khả dụng</span>
                        <b className="store-kpi-val kpi-brand">
                          {money(s.soDuKhaDung)}
                        </b>
                      </div>
                      <div className="store-kpi-item">
                        <span className="store-kpi-label">Đang giữ</span>
                        <b className="store-kpi-val kpi-amber">
                          {money(s.soDuTamGiu)}
                        </b>
                      </div>
                    </div>

                    {/* Primary CTA */}
                    <div className="store-expanded-footer">
                      <button
                        type="button"
                        className="store-expanded-cta"
                        disabled={!onViewStoreFinance}
                        title={
                          onViewStoreFinance
                            ? `Xem chi tiết tài chính của ${s.tenCuaHang}`
                            : "Hệ thống chưa cấu hình route chi tiết tài chính riêng cho cửa hàng"
                        }
                        onClick={() => {
                          if (onViewStoreFinance) {
                            onViewStoreFinance(s.maCuaHang);
                          }
                        }}
                      >
                        Xem chi tiết tài chính cửa hàng →
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Pagination Controls */}
      {filteredStores.length > PAGE_SIZE && (
        <Pagination currentPage={currentPage} totalItems={filteredStores.length} pageSize={PAGE_SIZE} onPageChange={setPage} unit="cửa hàng" />
      )}
    </div>
  );
}
