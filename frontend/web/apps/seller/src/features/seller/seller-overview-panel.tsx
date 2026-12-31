"use client";
import { BusinessAnalytics } from "@stillgood/shared/business-analytics";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Boxes,
  ChartNoAxesCombined,
  CircleCheck,
  Info,
  PackageCheck,
  PackagePlus,
  Plus,
  ScanLine,
  ShieldAlert,
  Store as StoreIcon,
  Truck,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Photo } from "../../components/ui/photo";
import { Status } from "../../components/ui/status";
import { Pagination } from "../../components/ui/pagination";
import {
  apiTime,
  list,
  request,
  num,
  raw,
  type Raw,
  send,
  str,
  formatApiDate,
  formatApiDateTime,
} from "../../lib/api";
import { lotList } from "./lot-list";
import { expiryLabel, lotExpiry, BUSINESS_TIME_ZONE } from "./lot-expiry";
import { useLotClock } from "./use-lot-clock";
import { lotInventorySummary } from "./lot-inventory-summary";
import { SellerProductStatsPanel } from "./seller-product-stats-panel";
import { useMarketplace } from "../shared/marketplace-provider";

function greeting() {
  const h = new Date().getHours();
  return h < 11
    ? "Chào buổi sáng"
    : h < 14
      ? "Chào buổi trưa"
      : h < 18
        ? "Chào buổi chiều"
        : "Chào buổi tối";
}

const EXPIRY_BUCKETS = [
  { key: "expired", text: "Đã hết hạn", tone: "red" },
  { key: "within3", text: "≤ 3 ngày", tone: "amber" },
  { key: "within7", text: "4 – 7 ngày", tone: "gold" },
  { key: "within14", text: "8 – 14 ngày", tone: "blue" },
  { key: "over14", text: "> 14 ngày", tone: "green" },
] as const;

function ExpiryDonut({ buckets }: { buckets: Record<string, number> }) {
  const total = Math.max(1, num(buckets.total));
  const r = 42;
  const circumference = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg className="ov-donut" viewBox="0 0 110 110" aria-label="Biểu đồ phân bổ hạn dùng tồn kho">
      <circle cx="55" cy="55" r={r} className="ov-donut-track" />
      {EXPIRY_BUCKETS.map((b) => {
        const value = num(buckets[b.key]);
        const fraction = value / total;
        const dash = fraction * circumference;
        const circle = (
          <circle
            key={b.key}
            cx="55"
            cy="55"
            r={r}
            className={`ov-donut-seg ${b.tone}`}
            strokeDasharray={`${dash} ${circumference - dash}`}
            strokeDashoffset={-offset}
          />
        );
        offset += dash;
        return circle;
      })}
    </svg>
  );
}

export function SellerOverviewPanel() {
  const {
    setSellerTab,
    dashboard,
    lots,
    sellerProducts,
    setLotFocusId,
    setLotExpiryFilter,
    setLotProductFilter,
    orders: refreshedOrders,
    session,
    sellerStore,
    sellerStores,
    busy,
    perform,
    refreshPrivate,
    setModal,
    setEditingProductId,
    setNewLotProductId,
    setNotice,
    viewOrder,
  } = useMarketplace();

  const lotNow = useLotClock();
  const currentLots = lotList(
    lots,
    sellerProducts,
    sellerStore,
    "all",
    0,
    1,
    Math.max(1, lots.length),
    lotNow,
  ).items;

  // Lô cần chú ý: ưu tiên lô đã hết hạn trước, sau đó xếp theo hạn dùng tăng dần
  const currentAlerts = currentLots
    .filter(
      (l) =>
        num(l.soLuongTon) > 0 &&
        !["DISPOSED", "RETURNED"].includes(str(l.trangThai)) &&
        ["expired", "today", "1-3", "4-7", "8-14"].includes(lotExpiry(l, lotNow).group),
    )
    .sort((a, b) => {
      const expA = lotExpiry(a, lotNow).expired ? 0 : 1;
      const expB = lotExpiry(b, lotNow).expired ? 0 : 1;
      if (expA !== expB) return expA - expB;
      return apiTime(a.hanSuDung) - apiTime(b.hanSuDung);
    });

  const inventoryExpiry = lotInventorySummary(currentLots, lotNow);
  const buckets = inventoryExpiry.buckets;
  const totalStockUnits = buckets.total;
  const expiredUnits = inventoryExpiry.expiredUnits;
  const expiringUnits = inventoryExpiry.nearExpiryUnits;
  const safeStockUnits = buckets.over14 ?? Math.max(0, totalStockUnits - expiringUnits - expiredUnits);

  // Phân biệt thuật ngữ rõ ràng: Mặt hàng (SKU), Lô hàng, Đơn vị hàng tồn
  const distinctSkus = new Set(currentLots.map((l) => num(l.maSanPham))).size;
  const activeLotsCount = currentLots.filter(
    (l) => num(l.soLuongTon) > 0 && !["DISPOSED", "RETURNED"].includes(str(l.trangThai)),
  ).length;

  // Hiệu quả bán hàng cận hạn (Khu vực E)
  const expirySales = raw(dashboard.expirySales);
  const soldUnits = num(expirySales.soldUnits);
  const nearExpirySoldUnits = num(expirySales.nearExpirySoldUnits);
  const unknownExpirySoldUnits = num(expirySales.unknownExpirySoldUnits);
  const knownSoldUnits = Math.max(0, soldUnits - unknownExpirySoldUnits);
  const hasValidSoldData = soldUnits > 0 && unknownExpirySoldUnits < soldUnits;

  // Cảnh báo xu hướng
  const trendOf = (v: unknown) => (v == null ? null : num(v));
  const expiringTrend = trendOf(dashboard.expiringTrend);
  const expiredTrend = trendOf(dashboard.expiredTrend);
  const trendLabel = str(dashboard.trendLabel) || "so với 7 ngày trước";
  const formatTrendVal = (val: number) =>
    Math.abs(val).toLocaleString("vi-VN", { maximumFractionDigits: 1 });

  // Đơn hàng gần đây
  const [orderPage, setOrderPage] = useState(1);
  const [alertPage, setAlertPage] = useState(1);
  const alertPageSize = 3;
  const [recent, setRecent] = useState<{
    key: string;
    items: Raw[];
    total: number;
    page: number;
    error: string;
  }>({ key: "", items: [], total: 0, page: 1, error: "" });
  const [loadingOrders, setLoadingOrders] = useState(false);
  const orderKey = `${sellerStore}:${orderPage}:${session?.accessToken}`;

  useEffect(() => {
    setOrderPage(1);
    setAlertPage(1);
  }, [sellerStore]);

  useEffect(() => {
    if (!sellerStore || !session) return;
    const controller = new AbortController();
    setLoadingOrders(true);
    request(`/api/seller/recent-orders?storeId=${sellerStore}&page=${orderPage}`, {
      signal: controller.signal,
    })
      .then((value) => {
        if (controller.signal.aborted) return;
        const result = raw(value);
        setRecent({
          key: orderKey,
          items: list(result.items),
          total: num(result.total),
          page: num(result.page),
          error: "",
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setRecent({
            key: orderKey,
            items: [],
            total: 0,
            page: orderPage,
            error: error instanceof Error ? error.message : "Không tải được đơn hàng.",
          });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingOrders(false);
      });
    return () => controller.abort();
  }, [sellerStore, session?.accessToken, orderPage, orderKey, refreshedOrders]);

  const orders = recent.key === orderKey ? recent.items : [];
  // Ưu tiên hiển thị các đơn PENDING / chờ xác nhận trước
  const sortedOrders = [...orders].sort((a, b) => {
    const isPendingA = ["PENDING", "PENDING_CONFIRMATION"].includes(str(a.trangThaiDonHang)) ? 0 : 1;
    const isPendingB = ["PENDING", "PENDING_CONFIRMATION"].includes(str(b.trangThaiDonHang)) ? 0 : 1;
    return isPendingA - isPendingB;
  });

  const storeName = sellerStores.find((s) => s.id === sellerStore)?.name ?? "";
  const pendingOrders = num(dashboard.pending);
  const fresh = !orders.length && !num(dashboard.orders);
  const ordersLoading = loadingOrders || recent.key !== orderKey;

  return (
    <div className="ov">
      {/* Khu vực A — Tổng quan và thao tác nhanh */}
      <div className="ov-top">
        <section className="ov-hero" aria-labelledby="ov-hello">
          <div className="ov-hero-main">
            <div className="ov-hero-top">
              <p className="ov-hero-eyebrow">Hôm nay</p>
              {storeName && (
                <span className="ov-hero-store">
                  <StoreIcon size={11} aria-hidden="true" />
                  {storeName}
                </span>
              )}
            </div>
            <h2 id="ov-hello">
              {greeting()}, {session?.fullName.split(" ").slice(-1)[0] ?? "bạn"}
            </h2>
            <p className="ov-hero-sub">
              {fresh
                ? "Hãy bắt đầu bằng việc thêm sản phẩm đầu tiên."
                : pendingOrders > 0
                  ? `Hôm nay cửa hàng của bạn có ${pendingOrders} đơn hàng mới cần xử lý.`
                  : "Mọi thứ đang ổn — không có đơn nào cần xử lý ngay."}
            </p>
            {!fresh && (
              <button
                type="button"
                className="ov-hero-cta"
                onClick={() => setSellerTab("orders")}
              >
                Xem đơn hàng <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          <svg className="ov-hero-art" viewBox="0 0 160 140" aria-hidden="true">
            <ellipse cx="80" cy="122" rx="54" ry="8" fill="#ffffff20" />
            <rect x="34" y="52" width="92" height="64" rx="6" fill="#d9a066" />
            <rect x="34" y="52" width="92" height="20" rx="6" fill="#c98a4e" />
            <path d="M34 72h92" stroke="#a9733a" strokeWidth="2" />
            <path d="M70 52v64M90 52v64" stroke="#a9733a" strokeWidth="2" />
            <path
              d="M46 58C38 40 50 22 68 24c4-14 28-16 34-2 16-2 26 14 18 28"
              fill="none"
              stroke="#8ef0bf"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M100 30c8-6 18-4 20 6s-8 16-18 14"
              fill="none"
              stroke="#5eeaa4"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </section>
        <div className="ov-quick-actions" role="group" aria-label="Thao tác nhanh">
          <button
            type="button"
            className="ov-quick-card"
            onClick={() => {
              setEditingProductId(0);
              setModal("product");
            }}
          >
            <span className="ov-quick-icon green">
              <Plus size={18} aria-hidden="true" />
            </span>
            <span>
              <b>Thêm sản phẩm</b>
              <small>Đăng sản phẩm mới</small>
            </span>
          </button>
          <button
            type="button"
            className="ov-quick-card"
            onClick={() => {
              setNewLotProductId(0);
              setModal("lot");
            }}
          >
            <span className="ov-quick-icon blue">
              <PackagePlus size={18} aria-hidden="true" />
            </span>
            <span>
              <b>Nhập lô hàng</b>
              <small>Cập nhật tồn kho</small>
            </span>
          </button>
          <button
            type="button"
            className="ov-quick-card"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                await send("/api/inventory/scan", "POST", {});
                await refreshPrivate();
                setNotice("Đã cập nhật cảnh báo hạn dùng.");
              })
            }
          >
            <span className="ov-quick-icon amber">
              <ScanLine size={18} aria-hidden="true" />
            </span>
            <span>
              <b>Quét hạn dùng</b>
              <small>Kiểm tra sản phẩm</small>
            </span>
          </button>
        </div>
      </div>

      {/* Khu vực D — Quản lý hạn sử dụng và tồn kho */}
      <section className="ov-card ov-expiry" aria-labelledby="ov-inv-title">
        <div className="ov-card-head">
          <div>
            <h3 id="ov-inv-title">Quản lý hạn sử dụng & tồn kho</h3>
            <p className="ov-sub">
              Phân định rõ số mặt hàng (SKU), số lô và tổng số lượng đơn vị hàng tồn thực tế
            </p>
          </div>
          <button
            type="button"
            className="ov-link"
            onClick={() => {
              setLotFocusId(0);
              setLotProductFilter(null);
              setLotExpiryFilter("all");
              setSellerTab("lots");
            }}
          >
            Quản lý lô hàng <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>

        {/* 4 Thẻ chỉ số tồn kho phân định rõ đơn vị */}
        <div className="ov-inv-kpis">
          <div className="ov-inv-kpi">
            <div className="ov-inv-kpi-head">
              <span className="ov-inv-kpi-label">Tổng đơn vị tồn kho</span>
              <span className="ov-inv-kpi-badge blue">
                <Boxes size={15} />
              </span>
            </div>
            <strong className="ov-inv-kpi-val">
              {totalStockUnits.toLocaleString("vi-VN")}{" "}
              <small style={{ fontSize: "14px", fontWeight: "normal", color: "#64748b" }}>
                đơn vị
              </small>
            </strong>
            <span className="ov-inv-kpi-sub">
              {distinctSkus} mặt hàng (SKU) · {activeLotsCount} lô hàng
            </span>
          </div>

          <div className="ov-inv-kpi">
            <div className="ov-inv-kpi-head">
              <span className="ov-inv-kpi-label">Tồn còn hạn an toàn</span>
              <span className="ov-inv-kpi-badge green">
                <PackageCheck size={15} />
              </span>
            </div>
            <strong className="ov-inv-kpi-val" style={{ color: "#059669" }}>
              {safeStockUnits.toLocaleString("vi-VN")}{" "}
              <small style={{ fontSize: "14px", fontWeight: "normal", color: "#64748b" }}>
                đơn vị
              </small>
            </strong>
            <span className="ov-inv-kpi-sub">Còn hạn trên 14 ngày</span>
          </div>

          <div className="ov-inv-kpi">
            <div className="ov-inv-kpi-head">
              <span className="ov-inv-kpi-label">Tồn sắp hết hạn</span>
              <span className="ov-inv-kpi-badge amber">
                <TriangleAlert size={15} />
              </span>
            </div>
            <strong className="ov-inv-kpi-val" style={{ color: "#d97706" }}>
              {expiringUnits.toLocaleString("vi-VN")}{" "}
              <small style={{ fontSize: "14px", fontWeight: "normal", color: "#64748b" }}>
                đơn vị
              </small>
            </strong>
            <span className="ov-inv-kpi-sub">
              {expiringTrend != null ? (
                expiringTrend > 0 ? (
                  <span className="ov-delta warn">
                    <ArrowUp size={11} /> +{formatTrendVal(expiringTrend)}% <small>{trendLabel}</small>
                  </span>
                ) : expiringTrend < 0 ? (
                  <span className="ov-delta good">
                    <ArrowDown size={11} /> -{formatTrendVal(expiringTrend)}% <small>{trendLabel}</small>
                  </span>
                ) : (
                  <span className="ov-delta flat">0% <small>không đổi</small></span>
                )
              ) : (
                <span>Còn tối đa 14 ngày</span>
              )}
            </span>
          </div>

          <div className="ov-inv-kpi">
            <div className="ov-inv-kpi-head">
              <span className="ov-inv-kpi-label">Tồn đã hết hạn</span>
              <span className="ov-inv-kpi-badge red">
                <ShieldAlert size={15} />
              </span>
            </div>
            <strong className="ov-inv-kpi-val" style={{ color: "#dc2626" }}>
              {expiredUnits.toLocaleString("vi-VN")}{" "}
              <small style={{ fontSize: "14px", fontWeight: "normal", color: "#64748b" }}>
                đơn vị
              </small>
            </strong>
            <span className="ov-inv-kpi-sub">
              {expiredTrend != null ? (
                expiredTrend > 0 ? (
                  <span className="ov-delta danger">
                    <ArrowUp size={11} /> +{formatTrendVal(expiredTrend)}% <small>{trendLabel}</small>
                  </span>
                ) : expiredTrend < 0 ? (
                  <span className="ov-delta good">
                    <ArrowDown size={11} /> -{formatTrendVal(expiredTrend)}% <small>{trendLabel}</small>
                  </span>
                ) : (
                  <span className="ov-delta flat">0% <small>không đổi</small></span>
                )
              ) : (
                <span style={{ color: "#b91c1c" }}>Cần hủy / thanh lý</span>
              )}
            </span>
          </div>
        </div>

        {/* Phân bổ tỷ lệ hạn dùng & Thao tác quét */}
        <div className="ov-inv-breakdown">
          <div className="ov-donut-body" style={{ margin: 0 }}>
            <div className="ov-donut-wrap">
              <ExpiryDonut buckets={buckets} />
              <div className="ov-donut-center">
                <strong>{totalStockUnits.toLocaleString("vi-VN")}</strong>
                <span>đơn vị tồn</span>
              </div>
            </div>
            <ul className="ov-expiry-legend">
              {EXPIRY_BUCKETS.map((b) => {
                const value = num(buckets[b.key]);
                const total = Math.max(1, totalStockUnits);
                return (
                  <li key={b.key}>
                    <span className={`ov-dot ${b.tone}`} /> {b.text}
                    <b>{value.toLocaleString("vi-VN")}</b>
                    <small>{Math.round((value / total) * 100)}%</small>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="ov-inv-actions">
            <div
              className={`ov-inv-rate-card ${expiringUnits === 0 ? "safe" : ""}`}
              title="Phân loại tính theo ngày Việt Nam (UTC+7), không gồm hàng đã hủy hoặc xuất trả."
            >
              <div className="ov-inv-rate-head">
                <span className="ov-inv-rate-label">
                  {expiringUnits === 0 ? (
                    <CircleCheck size={16} aria-hidden="true" />
                  ) : (
                    <TriangleAlert size={16} aria-hidden="true" />
                  )}
                  Tỷ lệ sắp hết hạn
                </span>
                <strong className="ov-inv-rate-val">
                  {inventoryExpiry.nearExpiryInventoryPercent.toLocaleString("vi-VN", {
                    maximumFractionDigits: 1,
                  })}
                  %
                </strong>
              </div>
              <div className="ov-inv-progress">
                <div
                  className="ov-inv-progress-bar"
                  style={{
                    width: `${Math.min(100, Math.max(0, inventoryExpiry.nearExpiryInventoryPercent))}%`,
                  }}
                />
              </div>
              <div className="ov-inv-rate-meta">
                <span>
                  {expiringUnits === 0 ? (
                    "Tất cả lô đều trong hạn an toàn"
                  ) : (
                    <>
                      <b>{expiringUnits.toLocaleString("vi-VN")}</b> /{" "}
                      {totalStockUnits.toLocaleString("vi-VN")} đơn vị (≤ 14 ngày)
                    </>
                  )}
                </span>
                <button
                  type="button"
                  className="ov-inv-rate-btn"
                  onClick={() => {
                    setLotFocusId(0);
                    setLotProductFilter(null);
                    setLotExpiryFilter(expiringUnits === 0 ? "all" : "near");
                    setSellerTab("lots");
                  }}
                >
                  {expiringUnits === 0 ? "Xem kho hàng" : "Xem lô cận hạn"}{" "}
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
            <p
              className="ov-sub"
              style={{
                margin: "12px 0 0",
                fontSize: "12px",
                color: "var(--text-3, #64748b)",
                lineHeight: 1.45,
              }}
            >
              Phân loại tính theo ngày Việt Nam (UTC+7), các nhóm không bị tính trùng. Không gồm hàng đã hủy hoặc xuất trả.
            </p>
          </div>
        </div>
      </section>

      {/* Khu vực B & C — Kết quả kinh doanh & Biểu đồ kinh doanh thống nhất */}
      <BusinessAnalytics
        endpoint={sellerStore ? `/api/stores/${sellerStore}/analytics` : ""}
        token={session?.accessToken}
        refreshKey={dashboard}
      />

      {/* Khu vực E — Hiệu quả tiêu thụ hàng cận hạn */}
      <section className="ov-card ov-expiry" aria-labelledby="ov-expiry-sales-title">
        <div className="ov-card-head">
          <div>
            <h3 id="ov-expiry-sales-title">Hiệu quả tiêu thụ hàng cận hạn</h3>
            <p className="ov-sub">
              Đo lường năng lực bán các sản phẩm cận hạn (≤ 14 ngày) trước khi hết hạn sử dụng
            </p>
          </div>
          <span className="ov-expiry-period">Ngưỡng cận hạn: ≤ 14 ngày</span>
        </div>

        <div className="ov-expiry-sales" style={{ display: "block" }}>
          <dl className="ov-expiry-metrics" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <div>
              <dt>Tổng đơn vị đã bán (ròng)</dt>
              <dd>{soldUnits.toLocaleString("vi-VN")}</dd>
              <small>Từ các đơn hoàn thành trong lịch sử</small>
            </div>
            <div>
              <dt>Bán ra khi cận hạn</dt>
              <dd className="ov-expiry-green">{nearExpirySoldUnits.toLocaleString("vi-VN")}</dd>
              <small>Xác định còn ≤ 14 ngày lúc đặt</small>
            </div>
            <div>
              <dt>Chưa lưu vết HSD lúc đặt</dt>
              <dd style={{ color: "#64748b" }}>{unknownExpirySoldUnits.toLocaleString("vi-VN")}</dd>
              <small>Đơn hàng cũ trước khi có snapshot</small>
            </div>
          </dl>

          {hasValidSoldData ? (
            <div className="ov-expiry-meter green">
              <div>
                <span>
                  Tỷ lệ bán cận hạn <small>trên các đơn có snapshot HSD</small>
                </span>
                <strong>
                  {((nearExpirySoldUnits / knownSoldUnits) * 100).toLocaleString("vi-VN", {
                    maximumFractionDigits: 1,
                  })}
                  %
                </strong>
              </div>
              <meter
                aria-label="Tỷ lệ sản phẩm cận hạn đã bán"
                min={0}
                max={100}
                value={(nearExpirySoldUnits / knownSoldUnits) * 100}
              />
              <p className="ov-expiry-footnote" style={{ marginTop: "8px" }}>
                {nearExpirySoldUnits.toLocaleString("vi-VN")} / {knownSoldUnits.toLocaleString("vi-VN")}{" "}
                sản phẩm có snapshot đã được bán kịp thời trước khi hết hạn.
              </p>
            </div>
          ) : (
            <div className="ov-expiry-notice neutral">
              <Info size={18} aria-hidden="true" />
              <p>
                <strong>Chưa đủ dữ liệu lịch sử hạn sử dụng tại thời điểm đặt hàng.</strong> Hiện có{" "}
                {unknownExpirySoldUnits.toLocaleString("vi-VN")} / {soldUnits.toLocaleString("vi-VN")}{" "}
                sản phẩm đã bán thuộc các đơn hàng hoàn tất trước thời điểm hệ thống ghi nhận snapshot hạn dùng lúc đặt. Hệ thống không tính tỷ lệ 0% để tránh phản ánh sai lệch hiệu quả tiêu thụ. Tỷ lệ này sẽ tự động cập nhật khi có đơn hàng mới phát sinh.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Khu vực F — Danh sách cần chú ý */}
      <div className="ov-grid">
        <section className="ov-card ov-orders" aria-labelledby="ov-orders-title">
          <div className="ov-card-head">
            <h3 id="ov-orders-title">
              Đơn hàng gần đây
              {pendingOrders > 0 && (
                <span className="ov-pill amber">{pendingOrders} đơn mới cần xử lý</span>
              )}
            </h3>
            <button
              type="button"
              className="ov-link"
              onClick={() => setSellerTab("orders")}
            >
              Xem tất cả <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          {ordersLoading && !sortedOrders.length ? (
            <div className="ov-skel" role="status" aria-busy="true" aria-label="Đang tải đơn hàng">
              {[0, 1, 2].map((i) => (
                <span key={i} aria-hidden="true" />
              ))}
            </div>
          ) : sortedOrders.length ? (
            <div className="ov-table-scroll">
              <table className="ov-orders-table">
                <thead>
                  <tr>
                    <th>Mã đơn</th>
                    <th>Khách hàng</th>
                    <th>Sản phẩm</th>
                    <th>Hình thức</th>
                    <th>Thời gian</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedOrders.map((o) => (
                    <tr key={num(o.maDonHang)}>
                      <td className="ov-order-id">#{str(o.maDonHang)}</td>
                      <td>
                        <span className="ov-order-customer">
                          <span className="ov-order-avatar">
                            {(str(o.tenNguoiNhan) || "?").slice(0, 1).toUpperCase()}
                          </span>
                          {str(o.tenNguoiNhan)}
                        </span>
                      </td>
                      <td>
                        <span className="ov-order-product">
                          <Photo src={str(o.previewImage)} alt={str(o.previewName)} />
                          <span className="ov-order-product-name" title={str(o.previewName)}>
                            {str(o.previewName)}
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className="ov-receive-type">
                          {str(o.loaiNhanHang) === "STORE_PICKUP" ? (
                            <StoreIcon size={14} />
                          ) : (
                            <Truck size={14} />
                          )}
                          {str(o.loaiNhanHang) === "STORE_PICKUP" ? "Tại quầy" : "Giao hàng"}
                        </span>
                      </td>
                      <td className="ov-nowrap">
                        {formatApiDateTime(o.ngayDatHang, {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </td>
                      <td>
                        <Status value={str(o.trangThaiDonHang)} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="ov-view-btn"
                          onClick={() => viewOrder(num(o.maDonHang))}
                        >
                          Xem
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : recent.error ? (
            <p className="warning" role="alert">
              {recent.error}
            </p>
          ) : (
            <p className="ov-empty">
              Chưa có đơn hàng. Khi khách đặt mua, đơn mới sẽ xuất hiện ở đây.
            </p>
          )}
          {!ordersLoading && !recent.error && recent.total > 0 && (
            <Pagination
              currentPage={recent.page}
              totalItems={recent.total}
              pageSize={5}
              onPageChange={setOrderPage}
              unit="đơn hàng"
            />
          )}
        </section>

        <section className="ov-card ov-alerts" aria-labelledby="ov-alerts-title">
          <div className="ov-card-head">
            <h3 id="ov-alerts-title">Lô hàng cần ưu tiên xử lý</h3>
            <button
              type="button"
              className="ov-link"
              onClick={() => {
                setLotProductFilter(null);
                setLotFocusId(0);
                setLotExpiryFilter("near");
                setSellerTab("lots");
              }}
            >
              Xem tất cả <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          {currentAlerts.length ? (
            <>
              <ul className="ov-alert-list">
                {currentAlerts
                  .slice((alertPage - 1) * alertPageSize, alertPage * alertPageSize)
                  .map((a) => {
                    const product = raw(a.product);
                    const isExpired = lotExpiry(a, lotNow).expired;
                    const left = lotExpiry(a, lotNow).days ?? 999;
                    const tone = isExpired ? "red" : left <= 3 ? "amber" : "blue";
                    return (
                      <li key={num(a.maLo)}>
                        <button
                          type="button"
                          className="ov-alert ov-alert-thumb"
                          onClick={() => {
                            setLotProductFilter(null);
                            setLotFocusId(num(a.maLo));
                            setLotExpiryFilter("all");
                            setSellerTab("lots");
                          }}
                        >
                          <Photo src={str(a.hinhAnh || product.hinhAnh)} alt={str(product.tenSanPham)} />
                          <span className="ov-alert-text">
                            <b>{str(product.tenSanPham)}</b>
                            <small>
                              Lô #{str(a.maLoCuaNguoiBan) || str(a.maLo)} · HSD{" "}
                              {a.hanSuDung
                                ? formatApiDate(a.hanSuDung, {
                                    day: "numeric",
                                    month: "numeric",
                                    timeZone: BUSINESS_TIME_ZONE,
                                  })
                                : ""}
                            </small>
                            {isExpired && (
                              <small style={{ color: "#b91c1c", fontWeight: 500 }}>
                                Không còn được phép bán · Cần hủy / xuất trả
                              </small>
                            )}
                          </span>
                          <span className={`ov-pill ${tone}`}>
                            {isExpired ? "Đã hết hạn" : expiryLabel(a.hanSuDung, lotNow)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
              {currentAlerts.length > 0 && (
                <Pagination
                  currentPage={alertPage}
                  totalItems={currentAlerts.length}
                  pageSize={alertPageSize}
                  onPageChange={setAlertPage}
                  unit="lô cần xử lý"
                />
              )}
              <div className="ov-tip" style={{ marginTop: "16px" }}>
                <ChartNoAxesCombined size={16} aria-hidden="true" />
                <div>
                  <b>Mẹo bán hàng hiệu quả</b>
                  <p>
                    Sản phẩm gần hết hạn (≤ 3 ngày) nên được giảm giá để tăng tốc tiêu thụ, tránh lãng phí. Lô đã quá hạn phải tiêu hủy hoặc xuất trả ngay.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <p className="ov-empty">
              <CircleCheck size={18} aria-hidden="true" /> Không có lô còn tồn cần chú ý về hạn dùng.
            </p>
          )}
        </section>
      </div>

      {/* Hiệu suất sản phẩm */}
      <SellerProductStatsPanel />
    </div>
  );
}
