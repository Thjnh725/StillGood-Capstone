"use client";
import { formatLotExpiry } from '../../../../../lib/lot-expiry-display';
import { useEffect, useState } from "react";
import { LotPriceDialog } from "./lot-price-dialog";
import { lotList, type LotFilters } from "./lot-list";
import {
  BUSINESS_TIME_ZONE,
  canRepriceLot,
  expiryLabel,
  lotExpiry,
} from "./lot-expiry";
import {
  automaticPriceRequest,
  applyAutomaticPriceBatch,
} from "./lot-price-action";
import { useLotClock } from "./use-lot-clock";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Clock,
  PackageCheck,
  Plus,
  RefreshCw,
  Pencil,
  ShieldAlert,
  TriangleAlert,
  Pause,
  Play,
} from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { Status } from "../../components/ui/status";
import { Pagination } from "../../components/ui/pagination";
import {
  SearchableSelect,
  type SearchableOption,
} from "../../components/ui/searchable-select";
import {
  apiTime,
  money,
  num,
  raw,
  resolveImageUrl,
  send,
  str,
  formatApiDateTime,
  request,
  ApiError,
} from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
function ExpiryBadge({ iso, now }: { iso: unknown; now: number }) {
  const group = lotExpiry(iso, now).group;
  const tone =
    group === "expired"
      ? "bad"
      : ["today", "1-3"].includes(group)
        ? "warn"
        : group === "4-7"
          ? "soon"
          : group === "8-14"
            ? "watch"
            : group === "unknown"
              ? "neutral"
              : "ok";
  return <span className={`expiry ${tone}`}>{expiryLabel(iso, now)}</span>;
}

function formatDate(iso: string) {
  return formatApiDateTime(iso, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: BUSINESS_TIME_ZONE,
  });
}

function formatDateTime(iso: string) {
  return formatApiDateTime(iso, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: BUSINESS_TIME_ZONE,
  });
}

export function SellerLotsPanel() {
  const {
    busy,
    error,
    perform,
    refreshPrivate,
    sellerStore,
    setModal,
    sellerProducts,
    lotProductFilter,
    setLotProductFilter,
    setSellerTab,
    setEditingProductId,
    setNewLotProductId,
    setNotice,
    markReplaceHistory,
    lots,
    lotsLoading,
    lotsError,
    lotFocusId,
    setLotFocusId,
    lotExpiryFilter,
    setLotExpiryFilter,
    setSellerStore,
  } = useMarketplace();
  const [editingLot, setEditingLot] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [stockFilter, setStockFilter] = useState("all");
  const [pricingFilter, setPricingFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [targetLoading, setTargetLoading] = useState(!!lotFocusId);
  const [targetError, setTargetError] = useState("");
  const [targetRetry, setTargetRetry] = useState(0);
  const now = useLotClock();
  // Use the existing V2 inventory already loaded by refreshPrivate().
  // Pagination/filtering here changes presentation, not the API contract.
  const loading = lotsLoading || targetLoading;
  const loadError = lotsError || targetError;
  useEffect(() => {
    if (!lotFocusId) {
      setTargetLoading(false);
      setTargetError("");
      return;
    }
    let alive = true;
    setTargetLoading(true);
    setTargetError("");
    request(`/api/lots/${lotFocusId}/location`)
      .then((value) => {
        if (!alive) return;
        const location = raw(value);
        setSellerStore(num(location.maCuaHang));
        setLotProductFilter(null);
        setLotExpiryFilter("all");
        setStockFilter("all");
        setPricingFilter("all");
        setStatusFilter("all");
        setQuery("");
        setPage(1);
      })
      .catch((reason: unknown) => {
        if (alive)
          setTargetError(
            reason instanceof ApiError && [403, 404].includes(reason.status)
              ? "Không tìm thấy lô hàng hoặc bạn không có quyền truy cập."
              : "Không tải được lô hàng từ liên kết. Hãy kiểm tra kết nối và thử lại.",
          );
      })
      .finally(() => {
        if (alive) setTargetLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [lotFocusId, targetRetry, setSellerStore, setLotProductFilter, setLotExpiryFilter]);
  const result = lotList(
    lots,
    sellerProducts,
    sellerStore,
    "all",
    num(lotProductFilter?.maSanPham),
    page,
    pageSize,
    now,
    {
      expiry: lotExpiryFilter as LotFilters["expiry"],
      stock: stockFilter,
      pricing: pricingFilter,
      status: statusFilter,
      query,
      lotId: lotFocusId,
    },
  );
  const { items: storeLots, summary, currentPage } = result;
  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
    setEditingLot(0);
  }, [
    sellerStore,
    lotProductFilter,
    lotExpiryFilter,
    stockFilter,
    pricingFilter,
    statusFilter,
    query,
    lotFocusId,
    pageSize,
  ]);
  useEffect(() => {
    if (lotProductFilter && num(lotProductFilter.maCuaHang) !== sellerStore)
      setLotProductFilter(null);
  }, [sellerStore, lotProductFilter, setLotProductFilter]);
  const selected = storeLots.find((l) => num(l.maLo) === editingLot);
  const selectedProduct = selected ? raw(selected.product) : undefined;
  const selectableLots = storeLots.filter((l) => canRepriceLot(l, now));
  const selectedLots = selectableLots.filter((l) =>
    selectedIds.includes(num(l.maLo)),
  );
  const allSelected =
    selectableLots.length > 0 && selectedLots.length === selectableLots.length;
  useEffect(() => {
    setSelectedIds([]);
  }, [page]);
  const stats = [
    {
      id: "all",
      label: "Tổng số lô hàng",
      value: num(result.expiryCounts.all),
      sub: `${num(summary.totalUnits).toLocaleString("vi-VN")} đơn vị tồn`,
      icon: Boxes,
      tone: "blue",
    },
    {
      id: "over14",
      label: "Lô an toàn (> 14 ngày)",
      value: num(result.expiryCounts.over14),
      sub: `${num(summary.safeUnits).toLocaleString("vi-VN")} đơn vị`,
      icon: PackageCheck,
      tone: "green",
    },
    {
      id: "near",
      label: "Lô cận hạn (≤ 14 ngày)",
      value: num(result.expiryCounts.near),
      sub: `${num(summary.nearUnits).toLocaleString("vi-VN")} đơn vị đẩy bán`,
      icon: TriangleAlert,
      tone: "amber",
    },
    {
      id: "expired",
      label: "Lô đã hết hạn",
      value: num(result.expiryCounts.expired),
      sub: `${num(summary.expiredUnits).toLocaleString("vi-VN")} đơn vị cấm bán`,
      icon: ShieldAlert,
      tone: "red",
    },
  ];
  const productOptions: SearchableOption[] = [
    { value: "0", label: "Tất cả sản phẩm" },
    ...sellerProducts
      .filter((p) => num(p.maCuaHang) === sellerStore)
      .map((p) => ({
        value: String(num(p.maSanPham)),
        label: str(p.tenSanPham),
        subLabel: p.maSKU ? `SKU: ${str(p.maSKU)}` : undefined,
        image: resolveImageUrl(str(p.hinhAnh)) || undefined,
      })),
  ];
  return (
    <>
      {lotProductFilter && (
        <div
          className="lot-product-bar"
          role="region"
          aria-label="Đang lọc theo sản phẩm"
        >
          <div className="lot-product-bar-main">
            <button
              type="button"
              className="secondary lot-back-button"
              onClick={() => {
                markReplaceHistory();
                setLotProductFilter(null);
                setSellerTab("products");
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại sản phẩm
            </button>
            <div className="lot-product-bar-meta">
              <span className="lot-product-bar-label">Lô của sản phẩm</span>
              <strong className="lot-product-bar-name">
                {str(lotProductFilter.tenSanPham)}
              </strong>
            </div>
          </div>
          <div className="lot-product-bar-actions">
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setEditingProductId(num(lotProductFilter.maSanPham));
                setModal("product");
              }}
            >
              Xem sản phẩm
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setLotProductFilter(null)}
            >
              Bỏ lọc sản phẩm
            </button>
          </div>
        </div>
      )}
      {selected && selectedProduct && (
        <LotPriceDialog
          key={editingLot}
          lot={selected}
          product={selectedProduct}
          onClose={() => setEditingLot(0)}
        />
      )}
      <div className="toolbar seller-lots-toolbar">
        <label className="search-box lot-search">
          <span className="sr-only">
            Tìm lô hàng theo sản phẩm, SKU hoặc mã lô
          </span>
          <input
            type="search"
            placeholder="Tìm sản phẩm, SKU, mã lô…"
            value={query}
            onChange={(e) => {
              setLotFocusId(0);
              setQuery(e.target.value);
            }}
          />
        </label>
        <div className="seller-lots-toolbar-actions">
          <button
            className="primary"
            onClick={() => {
              setNewLotProductId(0);
              setModal("lot");
            }}
          >
            <Plus size={16} />
            Nhập lô hàng
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              perform(async () => {
                await send("/api/inventory/scan", "POST", {});
                await refreshPrivate();
                setNotice("Đã cập nhật cảnh báo hạn dùng.");
              })
            }
          >
            <RefreshCw size={16} />
            Quét hạn dùng
          </button>
          {selectedLots.length > 0 && (
            <>
              <span role="status">
                Đã chọn {selectedLots.length} lô trên trang này
              </span>
              <button
                className="secondary"
                disabled={
                  busy || loading || !!loadError || !selectedLots.length
                }
                onClick={() =>
                  perform(async () => {
                    try {
                      await applyAutomaticPriceBatch(
                        selectedLots,
                        true,
                        (id, body) =>
                          send(`/api/lots/${id}/price`, "PUT", body),
                        (id) =>
                          setSelectedIds((ids) =>
                            ids.filter((value) => value !== id),
                          ),
                      );
                      setNotice("Đã bật giá tự động cho các lô đã chọn.");
                    } finally {
                      await refreshPrivate();
                    }
                  })
                }
              >
                <RefreshCw size={16} /> Bật giá tự động
              </button>
              <button
                className="secondary"
                disabled={
                  busy || loading || !!loadError || !selectedLots.length
                }
                onClick={() =>
                  perform(async () => {
                    try {
                      await applyAutomaticPriceBatch(
                        selectedLots,
                        false,
                        (id, body) =>
                          send(`/api/lots/${id}/price`, "PUT", body),
                        (id) =>
                          setSelectedIds((ids) =>
                            ids.filter((value) => value !== id),
                          ),
                      );
                      setNotice(
                        "Đã tắt giá tự động và giữ giá hiện tại cho các lô đã chọn.",
                      );
                    } finally {
                      await refreshPrivate();
                    }
                  })
                }
              >
                Tắt giá tự động
              </button>
            </>
          )}
        </div>
      </div>
      {error && !loadError && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {!!lotFocusId && (
        <div className="lot-focus-notice" role="status">
          Đang xem lô #{lotFocusId}
          <button className="secondary" onClick={() => setLotFocusId(0)}>
            Xem tất cả lô
          </button>
        </div>
      )}
      <div className="lot-stats-grid" aria-busy={loading} role="region" aria-label="Thống kê tổng quan lô hàng">
        {stats.map((s) => {
          const isSelected = lotExpiryFilter === s.id;
          return (
            <div
              className={`lot-stat-card tone-${s.tone}${isSelected ? " active" : ""}`}
              key={s.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              title={`Lọc theo ${s.label}`}
              onClick={() => {
                setLotFocusId(0);
                setLotExpiryFilter(s.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setLotFocusId(0);
                  setLotExpiryFilter(s.id);
                }
              }}
            >
              <div className="lot-stat-card-head">
                <span className="lot-stat-card-label">{s.label}</span>
                <span className="lot-stat-card-icon">
                  <s.icon size={17} />
                </span>
              </div>
              <strong className="lot-stat-card-val">
                {loading ? (
                  <span className="seller-skeleton skeleton-stat" aria-hidden="true" />
                ) : loadError ? (
                  "—"
                ) : (
                  `${s.value} lô`
                )}
              </strong>
              <span className="lot-stat-card-sub">
                {loading || loadError ? "—" : s.sub}
              </span>
            </div>
          );
        })}
      </div>
      <div className="lot-filter-grid">
        <label>
          Sản phẩm
          <SearchableSelect
            value={String(num(lotProductFilter?.maSanPham) || 0)}
            options={productOptions}
            placeholder="Tất cả sản phẩm"
            searchPlaceholder="Tìm sản phẩm, SKU…"
            onChange={(val) => {
              setLotFocusId(0);
              const prodId = Number(val || 0);
              setLotProductFilter(
                prodId > 0
                  ? sellerProducts.find((p) => num(p.maSanPham) === prodId) || null
                  : null,
              );
            }}
          />
        </label>
        <label>
          Tồn kho
          <select
            value={stockFilter}
            onChange={(e) => {
              setLotFocusId(0);
              setStockFilter(e.target.value);
            }}
          >
            <option value="all">Tất cả tồn kho</option>
            <option value="in-stock">Còn hàng</option>
            <option value="sold-out">Hết hàng</option>
          </select>
        </label>
        <label>
          Định giá
          <select
            value={pricingFilter}
            onChange={(e) => {
              setLotFocusId(0);
              setPricingFilter(e.target.value);
            }}
          >
            <option value="all">Tất cả cách định giá</option>
            <option value="auto">Tự động</option>
            <option value="manual">Thủ công</option>
          </select>
        </label>
        <label>
          Trạng thái ghi nhận
          <select
            value={statusFilter}
            onChange={(e) => {
              setLotFocusId(0);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">Tất cả trạng thái</option>
            {[
              "ACTIVE",
              "PAUSED",
              "SOLD_OUT",
              "EXPIRED",
              "DISPOSED",
              "RETURNED",
            ].map((s) => (
              <option key={s} value={s}>
                {
                  (
                    {
                      ACTIVE: "Đang bán",
                      PAUSED: "Tạm ngưng",
                      SOLD_OUT: "Hết hàng",
                      EXPIRED: "Đã hết hạn",
                      DISPOSED: "Đã hủy",
                      RETURNED: "Đã trả",
                    } as Record<string, string>
                  )[s]
                }
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        className="lot-expiry-tabs"
        role="group"
        aria-label="Lọc hạn sử dụng"
      >
        {[
          ["all", "Tất cả"],
          ["near", "Cận hạn ≤14 ngày"],
          ["1-3", "1–3 ngày"],
          ["4-7", "4–7 ngày"],
          ["8-14", "8–14 ngày"],
          ["over14", "Trên 14 ngày"],
          ["today", "Hết hạn hôm nay"],
          ["expired", "Đã hết hạn"],
          ["unknown", "Chưa rõ HSD"],
        ].map(([id, text]) => (
          <button
            key={id}
            type="button"
            className={lotExpiryFilter === id ? "chip selected" : "chip"}
            aria-pressed={lotExpiryFilter === id}
            onClick={() => {
              setLotFocusId(0);
              setLotExpiryFilter(id);
            }}
          >
            {text}
            <span>{loading || loadError ? "—" : result.expiryCounts[id]}</span>
          </button>
        ))}
      </div>
      <div className="table-wrap seller-lots-table" aria-busy={loading}>
        <table>
          <colgroup>
            <col style={{ width: 44 }} />
            <col />
            <col style={{ width: 135 }} />
            <col style={{ width: 170 }} />
            <col style={{ width: 115 }} />
            <col style={{ width: 145 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 152 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả lô đang hoạt động"
                  checked={allSelected}
                  disabled={
                    busy || loading || !!loadError || !selectableLots.length
                  }
                  onChange={(e) =>
                    setSelectedIds(
                      e.target.checked
                        ? selectableLots.map((l) => num(l.maLo))
                        : [],
                    )
                  }
                />
              </th>
              <th>Sản phẩm</th>
              <th>Lô hàng</th>
              <th>Hạn sử dụng</th>
              <th style={{ textAlign: "right" }}>Tồn kho</th>
              <th style={{ textAlign: "right" }}>Giá bán</th>
              <th title="Trạng thái ghi nhận" style={{ textAlign: "center" }}>
                Trạng thái
              </th>
              <th style={{ textAlign: "center" }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: Math.min(pageSize, 8) }, (_, row) => (
                <tr
                  className="lot-skeleton-row"
                  key={`loading-${row}`}
                  aria-hidden="true"
                >
                  <td>
                    <span className="seller-skeleton skeleton-checkbox" />
                  </td>
                  <td>
                    <div className="lot-product-cell">
                      <span className="seller-skeleton skeleton-photo" />
                      <div className="skeleton-lines">
                        <span className="seller-skeleton skeleton-line" />
                        <span className="seller-skeleton skeleton-line short" />
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="skeleton-lines">
                      <span className="seller-skeleton skeleton-line" />
                      <span className="seller-skeleton skeleton-line short" />
                    </div>
                  </td>
                  <td>
                    <div className="skeleton-lines">
                      <span className="seller-skeleton skeleton-line" />
                      <span className="seller-skeleton skeleton-line short" />
                    </div>
                  </td>
                  <td>
                    <span className="seller-skeleton skeleton-line" />
                  </td>
                  <td>
                    <span className="seller-skeleton skeleton-line" />
                  </td>
                  <td>
                    <span className="seller-skeleton skeleton-pill" />
                  </td>
                  <td>
                    <span className="seller-skeleton skeleton-pill" />
                  </td>
                </tr>
              ))}
            {!loading &&
              !loadError &&
              storeLots.map((l) => {
                const status = str(l.trangThai);
                const actionable = canRepriceLot(l, now);
                const product = raw(l.product);
                const price = raw(l.price);
                return (
                  <tr
                    key={num(l.maLo)}
                    data-lot-id={num(l.maLo)}
                    className={
                      lotFocusId === num(l.maLo) ? "lot-focused-row" : undefined
                    }
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Chọn lô #${num(l.maLo)}`}
                        checked={
                          actionable && selectedIds.includes(num(l.maLo))
                        }
                        disabled={busy || !actionable}
                        onChange={(e) =>
                          setSelectedIds((ids) =>
                            e.target.checked
                              ? [...ids, num(l.maLo)]
                              : ids.filter((id) => id !== num(l.maLo)),
                          )
                        }
                      />
                    </td>
                    <td>
                      <div className="lot-product-cell">
                        <Photo
                          src={str(l.hinhAnh || product?.hinhAnh)}
                          alt={str(product?.tenSanPham)}
                          className="lot-product-thumb"
                        />
                        <button
                          type="button"
                          className="text-button lot-product-name"
                          title={`Xem sản phẩm: ${str(product?.tenSanPham)}`}
                          onClick={() => {
                            setEditingProductId(num(product.maSanPham));
                            setModal("product");
                          }}
                        >
                          {str(product?.tenSanPham)}
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="lot-specs">
                        <span className="lot-code-tag">
                          {str(l.maLoCuaNguoiBan || l.maLoNhaSanXuat) ||
                            num(l.maLo)}
                        </span>
                        <span className="lot-unit-weight">
                          {str(product?.donViTinh || l.donViTinh) || "—"}
                          {num(product?.trongLuongGram) > 0
                            ? ` · ${num(product?.trongLuongGram)}g`
                            : ""}
                        </span>
                        {!!l.ngaySanXuat && (
                          <span className="lot-mfg-date">
                            NSX:{" "}
                            {new Date(
                              apiTime(str(l.ngaySanXuat)),
                            ).toLocaleDateString("vi-VN", {
                              timeZone: BUSINESS_TIME_ZONE,
                            })}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="lot-expiry-col">
                      <div className="lot-expiry-cell">
                        <span
                          className="lot-expiry-date"
                          title={formatDateTime(str(l.hanSuDung))}
                        >
                          {formatLotExpiry(l)}
                        </span>
                        <ExpiryBadge iso={l} now={now} />
                        <div
                          className={`lot-shelf-track ${lotExpiry(l, now).expired ? "expired" : (lotExpiry(l, now).days ?? 999) <= 3 ? "urgent" : (lotExpiry(l, now).days ?? 999) <= 7 ? "soon" : "fresh"}`}
                          title="Tỷ lệ thời gian sử dụng còn lại"
                        >
                          <span
                            style={{
                              width: `${Math.max(0, Math.min(100, ((apiTime(str(l.hanSuDung)) - Date.now()) / Math.max(1, apiTime(str(l.hanSuDung)) - apiTime(str(l.ngaySanXuat || l.ngayNhap)))) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="num-cell">
                      <div className="lot-stock-block">
                        <div className="lot-stock-main">
                          <span className="lot-stock-val">{str(l.soLuongTon)}</span>
                          <span className="lot-stock-total">
                            / {str(l.soLuongNhap)} {str(product?.donViTinh || l.donViTinh)}
                          </span>
                        </div>
                        {num(l.soLuongTon) <= 0 && (
                          <span className="status bad">Hết hàng</span>
                        )}
                      </div>
                    </td>
                    <td className="num-cell">
                      <div className="lot-price-block">
                        <div className="lot-price-main">
                          <span className="lot-price-val">
                            {money(num(price.giaBan))}
                          </span>
                          {num(price.phanTramGiam) > 0 && (
                            <span className="lot-discount-badge">
                              -{Math.round(num(price.phanTramGiam))}%
                            </span>
                          )}
                        </div>
                        {num(price.phanTramGiam) > 0 && (
                          <s className="lot-price-original">
                            {money(num(price.giaGoc))}
                          </s>
                        )}
                        <span
                          className={`lot-pricing-label ${l.tuDongDieuChinhGia ? "auto" : "manual"}`}
                        >
                          {l.tuDongDieuChinhGia ? "Giá tự động" : "Giá thủ công"}
                        </span>
                      </div>
                    </td>
                    <td className="lot-status-cell">
                      {status === "PAUSED" ? <span className="status pending">Tạm ngưng</span> : <Status value={status} />}
                      {status === "ACTIVE" &&
                        lotExpiry(l, now).expired && (
                          <small className="table-subtext">
                            Đã quá HSD, không thể đổi giá. Quét để cập nhật
                            trạng thái.
                          </small>
                        )}
                    </td>
                    <td className="lot-actions-cell">
                      <div className="lot-row-actions">
                        <button
                          className="secondary"
                          aria-label={`${status === "PAUSED" ? "Bán lại" : "Tạm ngưng"} lô #${num(l.maLo)}`}
                          title={status === "PAUSED" ? "Bán lại" : "Tạm ngưng"}
                          disabled={busy || !["ACTIVE", "PAUSED"].includes(status) || apiTime(str(l.hanSuDung)) <= now || !Number.isFinite(apiTime(str(l.hanSuDung))) || num(l.soLuongTon) <= 0}
                          onClick={() => perform(async () => {
                            const nextStatus = status === "PAUSED" ? "ACTIVE" : "PAUSED";
                            await send(`/api/lots/${num(l.maLo)}/status`, "PATCH", { trangThai: nextStatus });
                            setSelectedIds((ids) => ids.filter((id) => id !== num(l.maLo)));
                            await refreshPrivate();
                            setNotice(nextStatus === "PAUSED" ? "Đã tạm ngưng bán lô hàng." : "Đã mở bán lại lô hàng.");
                          })}
                        >
                          {status === "PAUSED" ? <Play size={17} /> : <Pause size={17} />}
                        </button>
                        <button
                          className="secondary"
                          aria-label={`Chỉnh giá lô #${num(l.maLo)}`}
                          title="Chỉnh giá"
                          disabled={busy || !actionable}
                          onClick={() => setEditingLot(num(l.maLo))}
                        >
                          <Pencil size={17} />
                        </button>
                        <button
                          className="secondary"
                          aria-label={`${l.tuDongDieuChinhGia ? "Tắt" : "Bật"} giá tự động cho lô #${num(l.maLo)}`}
                          title={
                            l.tuDongDieuChinhGia
                              ? "Tắt giá tự động, giữ giá hiện tại"
                              : "Bật giá tự động"
                          }
                          disabled={busy || !actionable}
                          onClick={() =>
                            perform(async () => {
                              await send(
                                `/api/lots/${num(l.maLo)}/price`,
                                "PUT",
                                automaticPriceRequest(l, !l.tuDongDieuChinhGia),
                              );
                              await refreshPrivate();
                              setNotice(
                                l.tuDongDieuChinhGia
                                  ? "Đã tắt giá tự động, giữ giá hiện tại."
                                  : "Đã bật giá tự động cho lô hàng.",
                              );
                            })
                          }
                        >
                          <RefreshCw size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        {loading && (
          <p role="status" className="sr-only">
            Đang tải lô hàng…
          </p>
        )}
        {loadError && (
          <div role="alert">
            {loadError}{" "}
            <button
              className="secondary"
              onClick={() => targetError ? setTargetRetry((value) => value + 1) : void perform(() => refreshPrivate())}
            >
              Thử lại
            </button>
          </div>
        )}
        {!loading && !loadError && !storeLots.length && (
          <Empty
            title="Không có lô hàng phù hợp"
            detail="Thử đổi bộ lọc, từ khóa hoặc nhập lô hàng mới."
          />
        )}
      </div>
      <Pagination
        currentPage={currentPage}
        totalItems={num(result.total)}
        pageSize={pageSize}
        pageSizeOptions={[25, 50, 100]}
        onPageChange={setPage}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setPage(1);
        }}
        unit="lô hàng"
        disabled={loading}
      />
    </>
  );
}
