"use client";
import {
  Beef,
  Candy,
  Carrot,
  Milk,
  Package,
  Soup,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { validateRevenueRange, shiftIsoDate } from "./revenue-range";
import { Photo } from "../../components/ui/photo";
import { money, num, raw, request, str, type Raw } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";

type CategoryStat = {
  maDanhMuc: number;
  tenDanhMuc: string;
  soMatHang: number;
  soLuongBan: number;
  doanhSo: number;
  tonKho: number;
  hetHanChuaBan: number;
  expiredUnits: number;
  within3Units: number;
  within7Units: number;
};

function groupByCategory(products: Raw[]): CategoryStat[] {
  const byId = new Map<number, CategoryStat>();
  for (const p of products) {
    const maDanhMuc = num(p.maDanhMuc);
    const existing = byId.get(maDanhMuc);
    const soLuongBan = num(p.soLuongBan);
    if (!existing) {
      byId.set(maDanhMuc, {
        maDanhMuc,
        tenDanhMuc: str(p.tenDanhMuc) || "Chưa phân loại",
        soMatHang: 1,
        soLuongBan,
        doanhSo: num(p.doanhSo),
        tonKho: num(p.tonKho),
        hetHanChuaBan: num(p.hetHanChuaBan),
        expiredUnits: num(p.expiredUnits),
        within3Units: num(p.within3Units),
        within7Units: num(p.within7Units),
      });
    } else {
      existing.soMatHang += 1;
      existing.soLuongBan += soLuongBan;
      existing.doanhSo += num(p.doanhSo);
      existing.tonKho += num(p.tonKho);
      existing.hetHanChuaBan += num(p.hetHanChuaBan);
      existing.expiredUnits += num(p.expiredUnits);
      existing.within3Units += num(p.within3Units);
      existing.within7Units += num(p.within7Units);
    }
  }
  return [...byId.values()];
}

const fmt = (n: number) => n.toLocaleString("vi-VN");

const CATEGORY_ICONS: { match: RegExp; icon: LucideIcon }[] = [
  { match: /bánh|kẹo|khô/i, icon: Candy },
  { match: /rau|củ|trái cây|tươi sống/i, icon: Carrot },
  { match: /thịt|hải sản|cá/i, icon: Beef },
  { match: /sữa/i, icon: Milk },
  { match: /soup|canh|chế biến/i, icon: Soup },
];
function categoryIcon(name: string): LucideIcon {
  return CATEGORY_ICONS.find((c) => c.match.test(name))?.icon ?? Package;
}

type Metric = "ton" | "ban" | "doanh" | "het";
const METRICS: { id: Metric; label: string }[] = [
  { id: "ton", label: "Tồn kho" },
  { id: "ban", label: "Đã bán" },
  { id: "doanh", label: "Doanh thu" },
  { id: "het", label: "Hết hạn" },
];
function metricValue(c: CategoryStat, metric: Metric) {
  switch (metric) {
    case "ton":
      return c.tonKho;
    case "ban":
      return c.soLuongBan;
    case "doanh":
      return c.doanhSo;
    case "het":
      return c.hetHanChuaBan;
  }
}
function metricText(c: CategoryStat, metric: Metric) {
  switch (metric) {
    case "ton":
      return `${fmt(c.tonKho)} tồn`;
    case "ban":
      return `${fmt(c.soLuongBan)} đã bán`;
    case "doanh":
      return money(c.doanhSo);
    case "het":
      return `${fmt(c.hetHanChuaBan)} hết hạn`;
  }
}
function expiryBadge(c: CategoryStat): { tone: string; text: string } {
  if (c.expiredUnits > 0) return { tone: "red", text: `${fmt(c.expiredUnits)} hết hạn` };
  if (c.within3Units > 0) return { tone: "amber", text: `${fmt(c.within3Units)} cần xử lý` };
  if (c.within7Units > 0) return { tone: "gold", text: `${fmt(c.within7Units)} cần chú ý` };
  return { tone: "green", text: "An toàn" };
}
function productTier(p: Raw) {
  if (num(p.expiredUnits) > 0) return 0;
  if (num(p.within3Units) > 0) return 1;
  if (num(p.within7Units) > 0) return 2;
  return 3;
}
function productBadge(tier: number): { tone: string; text: string } {
  return tier === 0
    ? { tone: "red", text: "Đã hết hạn" }
    : tier === 1
      ? { tone: "amber", text: "Còn ≤ 3 ngày" }
      : tier === 2
        ? { tone: "gold", text: "Còn 4 – 7 ngày" }
        : { tone: "green", text: "Còn hạn" };
}

export function SellerProductStatsPanel() {
  const { sellerStore, sellerStores, range, session, setSellerTab, setProductCategoryFilter } =
    useMarketplace();
  const [data, setData] = useState<Raw | null>(null);
  const [error, setError] = useState("");
  const [metric, setMetric] = useState<Metric>("ton");
  const [drawerCategory, setDrawerCategory] = useState<number | null>(null);
  const storeName = sellerStores.find((s) => s.id === sellerStore)?.name ?? "";

  useEffect(() => {
    if (!session || !sellerStore) return;
    const rangeError = validateRevenueRange(range);
    if (rangeError) {
      setError(rangeError);
      return;
    }
    let alive = true;
    const to = `${shiftIsoDate(range.to, 1)}T00:00:00Z`;
    request(`/api/stores/${sellerStore}/product-stats?from=${range.from}T00:00:00Z&to=${to}`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
      .then((v) => {
        if (alive) {
          setData(raw(v));
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Không tải được thống kê.");
      });
    return () => {
      alive = false;
    };
  }, [session, sellerStore, range.from, range.to]);

  useEffect(() => {
    setDrawerCategory(null);
  }, [sellerStore, range.from, range.to]);

  useEffect(() => {
    if (drawerCategory == null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerCategory(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerCategory]);

  const products = useMemo(
    () => (Array.isArray(data?.sanPham) ? (data?.sanPham as Raw[]) : []),
    [data],
  );
  const categories = useMemo(() => groupByCategory(products), [products]);
  const ranked = useMemo(
    () => [...categories].sort((a, b) => metricValue(b, metric) - metricValue(a, metric)).slice(0, 6),
    [categories, metric],
  );
  if (!sellerStore) return null;
  const maxValue = Math.max(1, ...ranked.map((c) => metricValue(c, metric)));

  const activeCategory = categories.find((c) => c.maDanhMuc === drawerCategory);
  const categoryProducts = activeCategory
    ? products.filter((p) => num(p.maDanhMuc) === activeCategory.maDanhMuc)
    : [];
  const urgentProducts = [...categoryProducts]
    .map((p) => ({ p, tier: productTier(p) }))
    .filter((x) => x.tier < 3)
    .sort((a, b) => a.tier - b.tier)
    .slice(0, 3);

  return (
    <section className="panel cat-perf-panel">
      <div className="cat-perf-head">
        <h2>Hiệu quả theo danh mục{storeName ? ` · ${storeName}` : ""}</h2>
        <button
          type="button"
          className="ov-link"
          onClick={() => {
            setProductCategoryFilter(null);
            setSellerTab("products");
          }}
        >
          Xem chi tiết →
        </button>
      </div>

      {error && <p className="warning" role="alert">{error}</p>}
      {!categories.length && !error && (
        <p className="list-empty">Chưa có dữ liệu bán hàng trong khoảng thời gian này.</p>
      )}

      {!!categories.length && (
        <>
          <div className="cat-metric-switch" role="group" aria-label="Chọn chỉ số">
            {METRICS.map((m) => (
              <button
                key={m.id}
                className={metric === m.id ? "cat-metric selected" : "cat-metric"}
                aria-pressed={metric === m.id}
                onClick={() => setMetric(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <ul className="cat-rank-list">
            {ranked.map((c) => {
              const Icon = categoryIcon(c.tenDanhMuc);
              const badge = expiryBadge(c);
              const pct = Math.max(4, Math.round((metricValue(c, metric) / maxValue) * 100));
              const expanded = c.maDanhMuc === drawerCategory;
              return (
                <li key={c.maDanhMuc}>
                  <button
                    type="button"
                    className={expanded ? "cat-rank-row expanded" : "cat-rank-row"}
                    aria-expanded={expanded}
                    onClick={() => setDrawerCategory((cur) => (cur === c.maDanhMuc ? null : c.maDanhMuc))}
                  >
                    <span className="cat-rank-icon">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="cat-rank-name">{c.tenDanhMuc}</span>
                    <span className="cat-rank-bar-track">
                      <span className="cat-rank-bar" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="cat-rank-value">{metricText(c, metric)}</span>
                    <span className={`cat-rank-badge ${badge.tone}`}>{badge.text}</span>
                  </button>

                  {expanded && activeCategory && (
                    <div className="cat-expand" role="region" aria-label={activeCategory.tenDanhMuc}>
                      <div className="cat-modal-head">
                        <div>
                          <h3>{activeCategory.tenDanhMuc}</h3>
                          <small>{activeCategory.soMatHang} sản phẩm</small>
                        </div>
                        <button
                          type="button"
                          className="cat-drawer-close"
                          aria-label="Đóng"
                          onClick={() => setDrawerCategory(null)}
                        >
                          <X size={18} />
                        </button>
                      </div>

                      <div className="cat-modal-stats">
                        <div className="cat-modal-stat">
                          <span>Tồn kho</span>
                          <b>{fmt(activeCategory.tonKho)}</b>
                        </div>
                        <div className="cat-modal-stat">
                          <span>Đã bán</span>
                          <b>{fmt(activeCategory.soLuongBan)}</b>
                        </div>
                        <div className="cat-modal-stat">
                          <span>Hết hạn</span>
                          <b>{fmt(activeCategory.hetHanChuaBan)}</b>
                        </div>
                        <div className="cat-modal-stat">
                          <span>Doanh thu</span>
                          <b>{money(activeCategory.doanhSo)}</b>
                        </div>
                      </div>

                      <div className="cat-watch-row">
                        <span className="cat-watch-pill red">
                          <b>{fmt(activeCategory.expiredUnits)}</b> hết hạn
                        </span>
                        <span className="cat-watch-pill amber">
                          <b>{fmt(activeCategory.within3Units)}</b> ≤ 3 ngày
                        </span>
                        <span className="cat-watch-pill gold">
                          <b>{fmt(activeCategory.within7Units)}</b> từ 4 – 7 ngày
                        </span>
                      </div>

                      {!!urgentProducts.length && (
                        <>
                          <h4 className="cat-drawer-section-title">Sản phẩm cần xử lý</h4>
                          <ul className="cat-drawer-products">
                            {urgentProducts.map(({ p, tier }) => {
                              const pBadge = productBadge(tier);
                              return (
                                <li key={num(p.maSanPham)}>
                                  <Photo src={str(p.lotImage)} alt={str(p.tenSanPham)} />
                                  <span className="cat-drawer-product-text">
                                    <b>{str(p.tenSanPham)}</b>
                                    <small>
                                      {p.lotCode ? `Lô #${str(p.lotCode)} · ` : ""}
                                      {fmt(num(p.lotStock) || num(p.tonKho))} sản phẩm
                                    </small>
                                  </span>
                                  <span className={`cat-rank-badge ${pBadge.tone}`}>{pBadge.text}</span>
                                </li>
                              );
                            })}
                          </ul>
                          <button
                            type="button"
                            className="cat-modal-seeall"
                            onClick={() => {
                              setProductCategoryFilter(activeCategory.maDanhMuc);
                              setSellerTab("products");
                              setDrawerCategory(null);
                            }}
                          >
                            Xem tất cả {activeCategory.soMatHang} sản phẩm →
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className="cat-drawer-cta"
                        onClick={() => {
                          setProductCategoryFilter(activeCategory.maDanhMuc);
                          setSellerTab("products");
                          setDrawerCategory(null);
                        }}
                      >
                        Xem chi tiết danh mục →
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
