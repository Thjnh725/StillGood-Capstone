"use client";
import { Pagination } from "../../packages/shared/pagination";
import { ProductGridSkeleton } from "../../components/ui/skeleton";
import {
  ArrowDownWideNarrow,
  Clock,
  Flame,
  Heart,
  SlidersHorizontal,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { useMarketplace } from "../shared/marketplace-provider";
import { ProductCard } from "./product-card";

export function CatalogGrid() {
  const {
    query,
    filtered,
    sort,
    setSort,
    onlyDeals,
    setOnlyDeals,
    minDiscount, setMinDiscount,
    minDays, setMinDays, maxDays, setMaxDays, expiryLevel, setExpiryLevel,
    favoritesOnly,
    setFavoritesOnly,
    category,
    setQuery,
    setCategory,
    catalogError,
    loading,

    total,
    page,

    setPage,
  } = useMarketplace();

  const sortOptions = [
    { value: "featured", label: "Bán chạy", icon: Sparkles },
    { value: "latest", label: "Mới nhất", icon: Clock },
    { value: "discount", label: "Giảm nhiều nhất 🔥", icon: Flame },
    { value: "price", label: "Giá thấp → cao", icon: ArrowDownWideNarrow },
  ] as const;

  const hasActiveFilters =
    onlyDeals || favoritesOnly || query || category !== "Tất cả" || minDays || maxDays || expiryLevel;

  return (
    <>
      <div className="section-heading">
        <h2>
          {query ? `Kết quả tìm kiếm cho “${query}”` : "Ưu đãi nổi bật hôm nay"}
          <span className="count">{total} sản phẩm</span>
        </h2>
      </div>

      <div
        className="sort-bar catalog-controls"
        role="group"
        aria-label="Sắp xếp và bộ lọc sản phẩm"
      >
        <div className="catalog-controls-row">
        <span className="sort-bar-label">Sắp xếp:</span>
        {sortOptions.map((opt) => (
          <button
            key={opt.value}
            className={sort === opt.value ? "sort-tab active" : "sort-tab"}
            aria-pressed={sort === opt.value}
            onClick={() => setSort(opt.value)}
          >
            <opt.icon size={15} />
            <span>{opt.label}</span>
          </button>
        ))}

        </div>
        <div className="catalog-controls-row">
        <span className="sort-bar-label">Bộ lọc:</span>
        <label className="catalog-expiry-field">Hạn còn từ (ngày)
          <input type="number" min="0" max="3650" step="1" value={minDays}
            onChange={(e) => setMinDays(e.target.value)} />
        </label>
        <label className="catalog-expiry-field">Đến (ngày)
          <input type="number" min="0" max="3650" step="1" value={maxDays}
            onChange={(e) => setMaxDays(e.target.value)} />
        </label>
        <label className="catalog-expiry-field">Mức cận hạn
          <select value={expiryLevel} onChange={(e) => setExpiryLevel(e.target.value)}>
            <option value="">Tất cả</option>
            <option value="SAME_DAY">Dưới 24 giờ</option>
            <option value="URGENT">Từ 1 đến 3 ngày</option>
            <option value="MEDIUM">Trên 3 đến 7 ngày</option>
            <option value="LIGHT">Trên 7 đến 14 ngày</option>
            <option value="NORMAL">Trên 14 ngày</option>
          </select>
        </label>

        <label className={onlyDeals ? "filter active discount-filter" : "filter discount-filter"}>
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>{minDiscount ? `Giảm từ ${minDiscount}%` : "Mức giảm giá"}</span>
          <select aria-label="Chọn mức giảm giá" value={minDiscount} onChange={(e) => setMinDiscount(Number(e.target.value))}>
            <option value={0}>Tất cả mức giảm</option>
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map(value => (
              <option key={value} value={value}>Giảm từ {value}%</option>
            ))}
          </select>
        </label>

        <button
          className={favoritesOnly ? "filter active" : "filter"}
          aria-pressed={favoritesOnly}
          onClick={() => setFavoritesOnly(!favoritesOnly)}
          title="Chỉ hiển thị sản phẩm đã lưu vào danh sách yêu thích"
        >
          <Heart size={14} fill={favoritesOnly ? "currentColor" : "none"} />
          <span>Yêu thích</span>
        </button>

        {hasActiveFilters && (
          <button
            className="text-button reset-filter-btn"
            onClick={() => {
              setOnlyDeals(false);
              setMinDays(""); setMaxDays(""); setExpiryLevel("");
              setFavoritesOnly(false);
              setQuery("");
              setCategory("Tất cả");
              setPage(1);
            }}
            title="Xóa tất cả bộ lọc và tìm kiếm"
          >
            <RotateCcw size={13} />
            <span>Xóa bộ lọc</span>
          </button>
        )}
        </div>
      </div>

      {loading ? (
        <ProductGridSkeleton label="Đang tìm những ưu đãi dành cho bạn…" />
      ) : catalogError && !filtered.length ? (
        <Empty
          title="Chưa tải được danh sách sản phẩm"
          detail="Bạn vui lòng tải lại trang để thử lại."
        >
          <button type="button" className="secondary" onClick={() => window.location.reload()}>
            Tải lại
          </button>
        </Empty>
      ) : filtered.length ? (
        <div className="product-grid">
          {filtered.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <Empty
          title="Chưa tìm thấy sản phẩm phù hợp"
          detail="Bạn thử tìm bằng từ khóa khác hoặc xóa bớt tiêu chí lọc xem sao nhé!"
        />
      )}

      {total > 20 && !loading && (
        <Pagination currentPage={page} totalItems={total} pageSize={20} onPageChange={setPage} disabled={loading} unit="sản phẩm" />
      )}
    </>
  );
}
