"use client";
import { Pagination } from "../../packages/shared/pagination";
import {
  ListSkeleton,
  ProductGridSkeleton,
} from "../../components/ui/skeleton";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Search,
} from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { ProductCard } from "../catalog/product-card";
import { useAvailableProducts } from "../catalog/use-available-products";
import { useMarketplace } from "../shared/marketplace-provider";
import { useBuyerLocation } from "./use-buyer-location";
import { coordinates, distanceKm, distanceLabel, lockNotice } from "./store-discovery";
import { useStorefront } from "./use-storefront";
import { apiTime, formatApiDate } from "../../lib/api";

export function StorefrontPage() {
  const path = usePathname() || "";
  const id = Number(path.split("/")[2]);
  return Number.isSafeInteger(id) && id > 0 ? (
    <Storefront key={id} id={id} />
  ) : (
    <Empty
      title="Không tìm thấy cửa hàng"
      detail="Vui lòng kiểm tra đường dẫn."
    />
  );
}
// Shop the visitor wanted to chat with before being sent to log in.
const PENDING_CHAT_KEY = "stillgood:pending-chat-store";

function Storefront({ id }: { id: number }) {
  const [sort, setSort] = useState("latest");
  const [minDiscount, setMinDiscount] = useState("0");
  const [input, setInput] = useState(""),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("all"),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  const { shop, profileError, products, total, loadingProducts, productError } =
    useStorefront(id, search, category, page, retry, sort, minDiscount);
  const visible = useAvailableProducts(products);
  const { origin } = useBuyerLocation();
  const { session, setAuth, setChatStoreId } = useMarketplace();
  const role = session?.role;
  // Back from the login page: open the chat that was asked for.
  useEffect(() => {
    if (role !== "Buyer") return;
    try {
      if (sessionStorage.getItem(PENDING_CHAT_KEY) !== String(id)) return;
      sessionStorage.removeItem(PENDING_CHAT_KEY);
    } catch {
      return;
    }
    setChatStoreId(id);
  }, [role, id, setChatStoreId]);
  if (profileError)
    return (
      <Empty title="Chưa mở được cửa hàng" detail={profileError}>
        <button className="secondary" onClick={() => setRetry((n) => n + 1)}>
          Thử lại
        </button>
        <Link href="/cua-hang" className="text-button">
          Xem các cửa hàng khác
        </Link>
      </Empty>
    );
  if (!shop) return <ListSkeleton rows={3} label="Đang tải cửa hàng" />;
  const distance = distanceKm(
    origin,
    coordinates(shop.latitude, shop.longitude),
  );
  return (
    <div className="shop-detail">
      <div className="breadcrumb">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <Link href="/cua-hang">Cửa hàng</Link>
        <span>/</span>
        <span>{shop.name}</span>
      </div>
      {lockNotice(shop) && (
        <p className="store-lock-note store-lock-banner" role="status">
          {lockNotice(shop)}
        </p>
      )}
      <section className="shop-hero">
        <div className="shop-identity">
          <div className="shop-logo">
            <Photo src={shop.image} alt={shop.name} />
          </div>
          <div className="shop-info">
            <span className="eyebrow">GIAN HÀNG STILLGOOD</span>
            <h1>{shop.name}</h1>
            <p className="shop-address">
              <MapPin size={16} />
              <span>{shop.address}</span>
            </p>
            <div className="shop-actions">
              <a
                className="secondary"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.address)}`}
              >
                <Navigation size={16} />
                Chỉ đường đến shop
              </a>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (!session) {
                    try {
                      sessionStorage.setItem(PENDING_CHAT_KEY, String(id));
                    } catch {
                      // Storage blocked: the buyer just clicks again after logging in.
                    }
                    setAuth("login");
                    return;
                  }
                  setChatStoreId(id);
                }}
              >
                <MessageCircle size={16} />
                Nhắn tin
              </button>
            </div>
          </div>
        </div>
        <div className="shop-stats">
          <div>
            <span className="shop-stat-icon">
              <Package size={18} />
            </span>
            <strong>{shop.productCount ?? 0}</strong>
            <span>Sản phẩm đang bán</span>
          </div>
          <div>
            <span className="shop-stat-icon">
              <MapPin size={18} />
            </span>
            <strong>{distanceLabel(distance)}</strong>
            <span>Khoảng cách đường thẳng</span>
          </div>
          {shop.joinedAt && Number.isFinite(apiTime(shop.joinedAt)) && (
            <div>
              <span className="shop-stat-icon">
                <CalendarDays size={18} />
              </span>
              <strong>
                {formatApiDate(shop.joinedAt)}
              </strong>
              <span>Tham gia StillGood</span>
            </div>
          )}
        </div>
      </section>
      <div className="shop-content">
        <aside className="shop-categories">
          <h2>Danh mục của shop</h2>
          <button
            aria-pressed={category === "all"}
            onClick={() => {
              setCategory("all");
              setPage(1);
            }}
          >
            Tất cả sản phẩm <span>{shop.productCount ?? 0}</span>
          </button>
          {shop.categories?.map((c) => (
            <button
              key={c.id}
              aria-pressed={category === String(c.id)}
              onClick={() => {
                setCategory(String(c.id));
                setPage(1);
              }}
            >
              {c.name}
              <span>{c.count}</span>
            </button>
          ))}
        </aside>
        <section className="shop-products">
          <form
            className="shop-search"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(input.trim());
              setPage(1);
            }}
          >
            <label className="shop-search-input">
              <Search size={18} />
              <input
                aria-label="Tìm sản phẩm trong shop"
                type="search"
                placeholder="Tìm sản phẩm trong shop này"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
            </label>
            <button className="primary">Tìm kiếm</button>
          </form>
          <div className="shop-product-filters">
            <label>
              <span>Sắp xếp</span>
              <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                <option value="latest">Mới nhất</option>
                <option value="featured">Bán chạy</option>
                <option value="discount">Giảm nhiều nhất</option>
                <option value="price">Giá thấp → cao</option>
              </select>
            </label>
            <label>
              <span>Mức giảm giá</span>
              <select value={minDiscount} onChange={(e) => { setMinDiscount(e.target.value); setPage(1); }}>
                <option value="0">Tất cả mức giảm</option>
                {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((value) => <option key={value} value={value}>Giảm từ {value}%</option>)}
              </select>
            </label>
            {(sort !== "latest" || minDiscount !== "0" || search || category !== "all") && (
              <button type="button" className="text-button" onClick={() => {
                setSort("latest"); setMinDiscount("0");
                setSearch(""); setInput(""); setCategory("all"); setPage(1);
              }}>Xóa bộ lọc</button>
            )}
          </div>
          <div className="shop-result-summary">
            <h2>{search ? `Kết quả cho “${search}”` : "Sản phẩm của shop"}</h2>
            <span className="shop-result-meta">
              <span>
                <b>{total}</b> sản phẩm
              </span>
            </span>
          </div>
          {loadingProducts ? (
            <ProductGridSkeleton count={4} />
          ) : productError ? (
            <Empty title="Chưa tải được sản phẩm" detail={productError}>
              <button
                className="secondary"
                onClick={() => setRetry((n) => n + 1)}
              >
                Thử lại
              </button>
            </Empty>
          ) : visible.length ? (
            <div className="product-grid">
              {visible.map((p) => (
                <ProductCard key={p.id} p={p} storeName={shop.name} />
              ))}
            </div>
          ) : (
            <Empty
              title={shop.locked ? "Cửa hàng đang tạm khóa" : "Chưa có sản phẩm phù hợp"}
              detail={
                shop.locked
                  ? "Sản phẩm của cửa hàng tạm thời không bán. Bạn vẫn có thể xem thông tin cửa hàng."
                  : "Sản phẩm hết hạn hoặc hết hàng không được hiển thị. Thử chọn danh mục khác."
              }
            />
          )}
          {total > 20 && (
            <Pagination currentPage={page} totalItems={total} pageSize={20} onPageChange={setPage} disabled={loadingProducts} unit="sản phẩm" />
          )}
        </section>
      </div>
    </div>
  );
}
