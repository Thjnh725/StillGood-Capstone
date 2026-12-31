"use client";
import {
  ArrowRight,
  AlertCircle,
  Clock,
  Lock,
  MapPin,
  Minus,
  Plus,
  Trash2,
  Store as StoreIcon,
} from "lucide-react";
import Link from "next/link";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { CartSkeleton } from "../../components/ui/skeleton";
import { ProductCard } from "../catalog/product-card";
import { money } from "../../lib/api";
import { expiryShortTag } from "../../lib/expiry";
import { useMarketplace } from "../shared/marketplace-provider";
import { useBuyerLocation } from "../stores/use-buyer-location";
import {
  coordinates,
  distanceKm,
  distanceLabel,
} from "../stores/store-discovery";

export function CartPage() {
  const {
    router,
    cartRows,
    cartState,
    session,
    refreshPrivate,
    perform,
    cartGroups,
    selectedLots,
    setDeselectedLots,
    busy,
    error,
    changeCart,
    cartTotal,
    products,
  } = useMarketplace();
  const { origin } = useBuyerLocation();
  const recommendations = products
    .filter(
      (p) =>
        p.price !== null &&
        !cartRows.some((x) => x.storeId === p.storeId && x.name === p.name),
    )
    .slice(0, 6);
  function toggleLot(lotId: number, checked: boolean) {
    setDeselectedLots((current) =>
      checked
        ? current.filter((id) => id !== lotId)
        : current.includes(lotId)
          ? current
          : [...current, lotId],
    );
  }
  function toggleGroup(ids: number[], checked: boolean) {
    setDeselectedLots((current) =>
      checked
        ? current.filter((id) => !ids.includes(id))
        : [...current, ...ids.filter((id) => !current.includes(id))],
    );
  }
  function toggleAll(checked: boolean) {
    setDeselectedLots(checked ? [] : cartRows.map((x) => x.lotId));
  }
  const hasUnavailableSelected = cartRows.some(
    (x) => selectedLots.includes(x.lotId) && !x.available,
  );
  if (session && (cartState.token !== session.accessToken || cartState.loading))
    return <CartSkeleton />;
  if (session && cartState.error)
    return (
      <Empty
        title="Không tải được giỏ hàng"
        detail="Kết nối máy chủ gặp lỗi. Vui lòng thử lại."
      >
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void perform(() => refreshPrivate())}
        >
          Thử lại
        </button>
      </Empty>
    );
  return (
    <>
      <div className="cart-shell">
        {!session ? (
          <Empty
            title="Bạn chưa đăng nhập"
            detail="Vui lòng đăng nhập để xem các món đồ trong giỏ hàng của bạn."
          >
            <Link href="/dang-nhap" className="primary">
              Đăng nhập ngay <ArrowRight size={17} />
            </Link>
          </Empty>
        ) : cartState.loading ? (
          <CartSkeleton />
        ) : cartRows.length ? (
          <>
            <section className="panel cart-panel">
              {hasUnavailableSelected && (
                <div className="cart-availability-notice" role="alert">
                  <AlertCircle size={20} aria-hidden="true" />
                  <div><strong>Một số sản phẩm không còn bán được</strong><p>Bỏ chọn sản phẩm hết hạn hoặc không khả dụng để tiếp tục thanh toán.</p></div>
                  <button type="button" onClick={() => toggleGroup(cartRows.filter((x) => !x.available).map((x) => x.lotId), false)}>Bỏ chọn sản phẩm không khả dụng</button>
                </div>
              )}
              {error && (
                <p className="warning" role="alert">
                  {error}
                </p>
              )}
              <div className="cart-table-head">
                <span />
                <span>Sản phẩm</span>
                <span>Hạn</span>
                <span>Đơn giá</span>
                <span>Số lượng</span>
                <span>Thành tiền</span>
                <span>Thao tác</span>
              </div>
              {cartGroups.map((group) => {
                const groupLotIds = group.items.map((x) => x.lotId);
                const groupSelected = group.items.filter((x) =>
                  selectedLots.includes(x.lotId),
                );
                const km = distanceKm(
                  origin,
                  coordinates(group.storeLatitude, group.storeLongitude),
                );
                return (
                  <div className="cart-store-group" key={group.storeId}>
                    <div className="cart-store-heading">
                      <label className="cart-store-select">
                        <input
                          type="checkbox"
                          aria-label={`Chọn tất cả sản phẩm của ${group.storeName}`}
                          checked={groupSelected.length === group.items.length}
                          onChange={(e) =>
                            toggleGroup(groupLotIds, e.target.checked)
                          }
                        />
                      </label>
                      <Link
                        href={`/cua-hang/${group.storeId}`}
                        className="cart-store-link"
                      >
                        <StoreIcon size={16} aria-hidden="true" />{" "}
                        {group.storeName}
                      </Link>
                      <span className="cart-store-address">
                        <MapPin size={12} aria-hidden="true" />
                        {group.storeAddress || "Chưa cập nhật địa chỉ"}
                        {km != null && <> · {distanceLabel(km)}</>}
                      </span>
                    </div>
                    {group.items.map((x) => (
                      <div
                        className={`cart-line${x.available ? "" : " cart-line-unavailable"}`}
                        key={x.lotId}
                      >
                        <input
                          type="checkbox"
                          className="cart-line-select"
                          aria-label={`Chọn ${x.name}`}
                          checked={selectedLots.includes(x.lotId)}
                          onChange={(e) => toggleLot(x.lotId, e.target.checked)}
                        />
                        <Link
                          href={`/san-pham/${x.productId}`}
                          className="cart-line-product"
                        >
                          <Photo src={x.image} alt={x.name} />
                          <div className="cart-line-info">
                            <h3>{x.name}</h3>
                            <p>Lô #{x.lotId}</p>
                            {!x.available && (
                              <span className="cart-unavailable-reason">
                                Sản phẩm không còn đủ điều kiện bán
                              </span>
                            )}
                          </div>
                        </Link>
                        <div className="cart-line-expiry">
                          {(() => {
                            const tag = expiryShortTag(x.expiry);
                            return (
                              <span
                                className={`expiry-pill expiry-pill--${tag.tone}`}
                              >
                                <Clock size={12} />
                                {tag.text}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="cart-line-unit-price">
                          <b>{money(x.price)}</b>
                          {x.discount > 0 && (
                            <>
                              <s>{money(x.originalPrice)}</s>
                              <span className="cart-discount-badge">
                                -{Math.round(x.discount)}%
                              </span>
                            </>
                          )}
                        </div>
                        <div className="cart-line-quantity">
                          <div className="quantity">
                            <button
                              type="button"
                              disabled={busy || !x.available}
                              aria-label="Giảm số lượng"
                              onClick={() => changeCart(x, -1)}
                            >
                              <Minus size={15} />
                            </button>
                            <span>{x.quantity}</span>
                            <button
                              type="button"
                              disabled={busy || !x.available}
                              aria-label="Tăng số lượng"
                              onClick={() => changeCart(x, 1)}
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                        </div>
                        <div className="cart-line-subtotal-cell">
                          <b>{money(x.price * x.quantity)}</b>
                        </div>
                        <div className="cart-line-action">
                          <button
                            type="button"
                            className="text-button cart-remove-button"
                            disabled={busy}
                            aria-label={`Xóa ${x.name} khỏi giỏ hàng`}
                            onClick={() => changeCart(x, -x.quantity)}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                            Xóa
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
              <Link className="text-button" href="/">
                <ArrowRight size={16} style={{ transform: "rotate(180deg)" }} />
                Tiếp tục mua sắm
              </Link>
            </section>
            <div className="cart-summary-bar">
              <div className="cart-summary-bar-select">
                <label>
                  <input
                    type="checkbox"
                    checked={selectedLots.length === cartRows.length}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                  Chọn tất cả ({cartRows.length})
                </label>
                <span className="cart-selected-count">Đã chọn {selectedLots.length} sản phẩm</span>
              </div>
              <div className="cart-summary-bar-right">
                <div className="cart-summary-bar-stats">
                  <div className="summary-line total">
                    <span>Tổng thanh toán</span>
                    <strong>{money(cartTotal)}</strong>
                  </div>
                  {hasUnavailableSelected && <span className="cart-summary-hint">Bỏ chọn sản phẩm không khả dụng để thanh toán</span>}
                </div>
                <button
                  className="primary cart-checkout-btn"
                  disabled={
                    busy || !selectedLots.length || hasUnavailableSelected
                  }
                  onClick={() => router.push("/thanh-toan")}
                >
                  <Lock size={16} /> Thanh toán
                </button>
              </div>
            </div>
          </>
        ) : (
          <Empty
            title="Giỏ hàng còn trống"
            detail="Khám phá những món đồ tốt với mức giá nhẹ hơn."
          >
            <Link href="/" className="primary">
              Khám phá ưu đãi <ArrowRight size={17} />
            </Link>
          </Empty>
        )}
      </div>
      {!!cartRows.length && !!recommendations.length && (
        <section className="cart-recommendations">
          <div className="section-heading">
            <h2>Có thể bạn cũng thích</h2>
          </div>
          <div className="product-grid">
            {recommendations.map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
