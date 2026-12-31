"use client";
import { PaginatedList } from "../../packages/shared/paginated-list";
import { ListSkeleton } from "../../components/ui/skeleton";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, MapPin, Navigation, Package, Search, X } from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { useMarketplace } from "../shared/marketplace-provider";
import { BuyerLocationPanel } from "./buyer-location-panel";
import { useBuyerLocation } from "./use-buyer-location";
import { useStoreDirectory } from "./use-store-directory";
import { discoverStores, distanceLabel, lockNotice } from "./store-discovery";
import { shippingProvince } from "../../lib/shipping-area";

export function StoresPage() {
  const { stores: cachedStores, selectedProvince, setSelectedProvince } = useMarketplace();
  const { stores, loading, error } = useStoreDirectory(cachedStores);
  const { origin } = useBuyerLocation();
  const [radius, setRadius] = useState("all"),
    [category, setCategory] = useState("all"),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("nearest");
  const categories = Array.from(
    new Map(
      stores.flatMap((s) =>
        (s.categories ?? []).map((c) => [c.id, c] as const),
      ),
    ).values(),
  ).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const result = discoverStores(
    selectedProvince ? stores.filter(s => shippingProvince(s.address) === shippingProvince(selectedProvince)) : stores,
    origin,
    origin && radius !== "all" ? Number(radius) : null,
    category === "all" ? null : Number(category),
    search,
    sort,
  );
  const unknown = result.filter((x) => x.distance === null).length;
  const hasFilters = !!selectedProvince || !!search || radius !== "all" || category !== "all";
  return (
    <div className="stores-page">
      <BuyerLocationPanel />
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <div className="sd-filters">
        <label className="sd-field sd-field-search">
          Tìm cửa hàng
          <span className="sd-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Tên shop hoặc địa chỉ"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </span>
        </label>
        <label className="sd-field">
          Khoảng cách
          <select
            disabled={!origin}
            value={origin ? radius : "all"}
            onChange={(e) => setRadius(e.target.value)}
          >
            <option value="all">Tất cả khoảng cách</option>
            {[1, 3, 5, 10, 20].map((k) => (
              <option value={k} key={k}>
                Trong {k} km
              </option>
            ))}
          </select>
        </label>
        <label className="sd-field">
          Cửa hàng bán
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="all">Tất cả loại sản phẩm</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="sd-field">
          Sắp xếp
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="nearest">Gần bạn nhất</option>
            <option value="name">Tên cửa hàng A–Z</option>
          </select>
        </label>
      </div>
      <div className="sd-summary">
        <span>
          <b>{result.length}</b> cửa hàng
          {selectedProvince ? ` tại ${selectedProvince}` : ""}
          {origin && unknown > 0 ? ` · ${unknown} cửa hàng chưa có tọa độ` : ""}
        </span>
        <button
          type="button"
          className="text-button"
          disabled={!hasFilters}
          onClick={() => {
            setSearch("");
            setSelectedProvince("");
            setRadius("all");
            setCategory("all");
          }}
        >
          <X size={14} /> Xóa bộ lọc
        </button>
      </div>

      <div className="sd-grid">
        {(<PaginatedList items={result} resetKey={`${search}:${category}:${radius}:${sort}:${selectedProvince}`} label="cửa hàng">{(pageItems) => pageItems.map(({ shop: s, distance }) => (
          <article className="sd-card" key={s.id}>
            <div className="sd-media">
              <Link href={`/cua-hang/${s.id}`} className="sd-photo" aria-label={s.name}>
                <Photo src={s.image} alt={s.name} />
              </Link>
              <span className="sd-distance">
                <MapPin size={13} />
                {distanceLabel(distance)}
              </span>
            </div>
            <div className="sd-body">
              <h2 title={s.name}>
                <Link href={`/cua-hang/${s.id}`}>{s.name}</Link>
              </h2>
              <p className="sd-address">
                <MapPin size={15} />
                <span>{s.address}</span>
              </p>
              {s.description && <p className="sd-desc">{s.description}</p>}
              {!!s.categories?.length && (
                <div className="sd-tags">
                  {s.categories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(String(c.id))}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
              {lockNotice(s) && <p className="store-lock-note">{lockNotice(s)}</p>}
              <p className="sd-count">
                <Package size={15} />
                <span>
                  <b>{s.productCount ?? "—"}</b> sản phẩm đang bán
                </span>
              </p>
              <div className="sd-actions">
                <Link className="sd-btn sd-btn-primary" href={`/cua-hang/${s.id}`}>
                  Ghé thăm shop <ArrowUpRight size={16} />
                </Link>
                <a
                  className="sd-btn sd-btn-outline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}`}
                >
                  <Navigation size={15} /> Chỉ đường
                </a>
              </div>
            </div>
          </article>
        ))}</PaginatedList>)}
      </div>
      {loading && !stores.length && <ListSkeleton rows={3} label="Đang tải cửa hàng" />}
      {!result.length && !loading && (
        <Empty
          title="Chưa tìm thấy cửa hàng phù hợp"
          detail="Thử tăng khoảng cách hoặc bỏ bớt bộ lọc."
        />
      )}
    </div>
  );
}
