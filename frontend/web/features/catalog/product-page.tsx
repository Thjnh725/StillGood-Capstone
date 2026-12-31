"use client";
import { useMemo, useState } from "react";
import { formatLotExpiry } from '../../lib/lot-expiry-display';
import { ProductDetailSkeleton } from "../../components/ui/skeleton";
import {
  CalendarDays,
  Clock,
  Heart,
  Link as LinkIcon,
  MapPin,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store as StoreIcon,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import {
  compactCount,
  money,
  apiTime,
  formatApiDate,
  formatApiDateTime,
} from "../../lib/api";
import { expiryTag } from "../../lib/expiry";
import { NearExpiryNotice } from "../../components/ui/near-expiry-notice";
import { useMarketplace } from "../shared/marketplace-provider";
import { ProductCard } from "./product-card";
import { DealTemperature } from "./deal-temperature";
import { useAvailableProducts } from "./use-available-products";
import { ProductReviews } from "../feedback/product-reviews";

export function ProductPage() {
  const {
    loading,
    detail: rawDetail,
    stores,
    selectedLot,
    setSelectedLot,
    activeImage,
    setActiveImage,
    setQuantity,
    quantity,
    busy,
    add,
    favorite,
    favorites,
    products,
    router,
    setNotice,
  } = useMarketplace();
  const detail = useAvailableProducts(rawDetail ? [rawDetail] : [])[0] ?? null;
  const [showAllLots, setShowAllLots] = useState(false);

  // Group lots that share the same calendar expiry date and price to prevent hundreds of duplicate options
  const lotGroups = useMemo(() => {
    if (!detail?.lots?.length) return [];

    // Sort lots by earliest expiry first (FEFO)
    const sorted = [...detail.lots].sort((a, b) => {
      const tA = apiTime(a.expiry);
      const tB = apiTime(b.expiry);
      if (tA !== tB) return tA - tB;
      return a.price - b.price;
    });

    const groups: Array<{
      key: string;
      primaryLot: (typeof detail.lots)[number];
      displayDate: string;
      totalStock: number;
      price: number;
      discount: number;
      expiry: string;
      tag: ReturnType<typeof expiryTag>;
      lotIds: number[];
    }> = [];

    for (const lot of sorted) {
      const dateKey = lot.expiry
        ? formatApiDate(lot.expiry, { timeZone: "Asia/Ho_Chi_Minh" })
        : "Không rõ";
      const groupKey = `${dateKey}_${lot.price}`;

      const existing = groups.find((g) => g.key === groupKey);
      if (existing) {
        existing.totalStock += lot.stock;
        existing.lotIds.push(lot.id);
      } else {
        groups.push({
          key: groupKey,
          primaryLot: lot,
          displayDate: dateKey,
          totalStock: lot.stock,
          price: lot.price,
          discount: lot.discount,
          expiry: lot.expiry,
          tag: expiryTag(lot.expiry),
          lotIds: [lot.id],
        });
      }
    }

    return groups;
  }, [detail?.lots]);

  const visibleGroups = showAllLots ? lotGroups : lotGroups.slice(0, 4);

  const activeLot = detail
    ? detail.lots.find((x) => x.id === selectedLot) || detail.lots[0]
    : undefined;
  const store = detail
    ? stores.find((x) => x.id === detail.storeId)
    : undefined;
  return loading ? (
    <ProductDetailSkeleton />
  ) : detail ? (
    <>
      <div className="breadcrumb">
        <Link href="/">Khám phá</Link>
        <span>/</span>
        <span>{detail.category}</span>
        <span>/</span>
        <span>{detail.name}</span>
      </div>
      <section className="detail-grid">
        <div className="detail-gallery">
          <div className="detail-photo">
            <Photo
              src={detail.images[activeImage] ?? detail.image}
              alt={detail.name}
            />
            {detail.discount > 0 && (
              <span className="discount">
                Giảm {Math.round(detail.discount)}%
              </span>
            )}
            {activeLot &&
              (() => {
                const tag = expiryTag(activeLot.expiry);
                return (
                  <span
                    className={`expiry expiry--${tag.tone}`}
                    title="Hạn sử dụng của lô hàng đang chọn"
                  >
                    <Clock size={13} aria-hidden="true" />
                    {tag.text}
                  </span>
                );
              })()}
          </div>
          {detail.images.length > 1 && (
            <div className="detail-thumbnails">
              {detail.images.map((url, i) => (
                <button
                  key={url + i}
                  type="button"
                  className={
                    i === activeImage
                      ? "detail-thumbnail selected"
                      : "detail-thumbnail"
                  }
                  aria-label={`Ảnh ${i + 1}`}
                  onClick={() => setActiveImage(i)}
                >
                  <Photo src={url} alt={`${detail.name} ${i + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="detail-info">
          <span className="eyebrow">
            <Link href={`/cua-hang/${detail.storeId}`}>
              {store?.name || "Cửa hàng đối tác"}
            </Link>
          </span>
          {store?.address && (
            <p className="small detail-store-address">
              <MapPin size={13} /> {store.address}
            </p>
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              margin: "0 0 8px",
            }}
          >
            <span className="product-category-tag detail-category-tag">
              {detail.category}
            </span>
            <DealTemperature
              discount={activeLot?.discount ?? detail.discount}
              expiryTone={
                activeLot ? expiryTag(activeLot.expiry).tone : undefined
              }
            />
          </div>
          <h1>{detail.name}</h1>
          <p className="product-rating-line">
            <span className="rating-stars">
              <Star
                size={16}
                fill={detail.reviewCount > 0 ? "currentColor" : "none"}
                aria-hidden="true"
              />
              {detail.reviewCount > 0 ? (
                <>
                  <b>{detail.rating.toFixed(1)}</b>/5
                </>
              ) : (
                "Chưa có đánh giá"
              )}
            </span>
            <span>
              <b>{detail.reviewCount}</b> đánh giá
            </span>
            <span>
              Đã bán <b>{compactCount(detail.soldCount)}</b>
            </span>
          </p>
          {detail.unit && <p className="small">Đơn vị tính: {detail.unit}</p>}
          <div className="detail-price">
            <strong>{money(activeLot?.price ?? detail.original)}</strong>
            {!!activeLot && activeLot.price < detail.original && (
              <del>{money(detail.original)}</del>
            )}
          </div>
          {!!activeLot && activeLot.price < detail.original && (
            <p className="detail-savings">
              Tiết kiệm {money(detail.original - activeLot.price)}
            </p>
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              margin: "18px 0 10px",
            }}
          >
            <h3 style={{ margin: 0 }}>Chọn lô hàng</h3>
            {detail.lots.length > 1 && (
              <span className="small" style={{ color: "var(--muted, #64748b)" }}>
                {lotGroups.length} mức hạn dùng ({detail.lots.length} lô còn hàng)
              </span>
            )}
          </div>
          {lotGroups.length ? (
            <>
              <div
                className="lot-options-container"
                style={{
                  maxHeight: showAllLots && lotGroups.length > 4 ? "340px" : "none",
                  overflowY: showAllLots && lotGroups.length > 4 ? "auto" : "visible",
                  paddingRight: showAllLots && lotGroups.length > 4 ? "4px" : "0",
                  margin: "6px 0",
                }}
              >
                {visibleGroups.map((g, i) => {
                  const isChecked = selectedLot
                    ? g.lotIds.includes(selectedLot)
                    : i === 0;
                  return (
                    <label className="lot-option" key={g.key}>
                      <input
                        type="radio"
                        name="lot"
                        checked={isChecked}
                        onChange={() => {
                          setSelectedLot(g.primaryLot.id);
                          setQuantity(1);
                        }}
                      />
                      <div>
                        <b>Hạn dùng: {g.displayDate}</b>
                        <span>
                          Còn {g.totalStock.toLocaleString("vi-VN")} sản phẩm · {money(g.price)}
                          {g.discount > 0 && ` · −${Math.round(g.discount)}%`}
                          {g.lotIds.length > 1 && ` · (${g.lotIds.length} lô cùng hạn)`}
                        </span>
                      </div>
                      <span className={`expiry expiry--${g.tag.tone} lot-expiry-tag`}>
                        {g.tag.text}
                      </span>
                    </label>
                  );
                })}
              </div>
              {lotGroups.length > 4 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setShowAllLots(!showAllLots)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    margin: "4px 0 14px",
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "var(--brand, #2e7d32)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: "4px 0",
                  }}
                >
                  {showAllLots
                    ? "▲ Thu gọn danh sách hạn dùng"
                    : `▼ Xem thêm ${lotGroups.length - 4} lựa chọn hạn dùng khác (${lotGroups.slice(4).reduce((s, x) => s + x.totalStock, 0).toLocaleString("vi-VN")} sp)`}
                </button>
              )}
            </>
          ) : (
            <p className="warning">Chưa có lô hàng còn bán được.</p>
          )}
          <div className="buy-row">
            <div className="quantity">
              <button
                aria-label="Giảm số lượng"
                disabled={quantity <= 1}
                onClick={() => setQuantity(quantity - 1)}
              >
                <Minus size={16} />
              </button>
              <span>{quantity}</span>
              <button
                aria-label="Tăng số lượng"
                disabled={quantity >= (activeLot?.stock ?? 0)}
                onClick={() => setQuantity(quantity + 1)}
              >
                <Plus size={16} />
              </button>
            </div>
            {!!activeLot && (
              <span
                className={
                  activeLot.stock <= 5
                    ? "stock-status stock-status--low"
                    : "stock-status"
                }
              >
                {activeLot.stock <= 5
                  ? `Chỉ còn ${activeLot.stock} sản phẩm`
                  : "Còn hàng"}
              </span>
            )}
            <button
              className="icon-button"
              aria-label="Yêu thích"
              onClick={() => favorite(detail.id)}
            >
              <Heart
                fill={favorites.includes(detail.id) ? "currentColor" : "none"}
              />
            </button>
          </div>
          {/* Notice for the lot that is actually selected, not for another lot of the same product. */}
          {activeLot && <NearExpiryNotice expiry={activeLot.expiry} />}
          <div className="buy-row-actions">
            <button
              className="secondary"
              disabled={busy || !detail.lots.length}
              onClick={() => add(detail, selectedLot, quantity)}
            >
              <ShoppingBag size={18} />
              Thêm vào giỏ hàng
            </button>
            <button
              className="primary"
              disabled={busy || !detail.lots.length}
              onClick={async () => {
                if (
                  await add(detail, activeLot?.id, quantity, {
                    silent: true,
                    buyNow: true,
                  })
                )
                  router.push("/thanh-toan");
              }}
            >
              Mua ngay
            </button>
          </div>
          <div className="share-row">
            <span className="small">Chia sẻ:</span>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                window.open(
                  `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}`,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              Facebook
            </button>
            <button
              type="button"
              className="text-button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setNotice("Đã sao chép liên kết sản phẩm.");
                } catch {
                  setNotice("Không sao chép được liên kết.");
                }
              }}
            >
              <LinkIcon size={14} />
              Sao chép liên kết
            </button>
          </div>
          <div className="detail-trust">
            <span>
              <ShieldCheck size={16} />
              Hạn dùng minh bạch, kiểm tra trước khi nhận hàng.
            </span>
            <span>
              <RotateCcw size={16} />
              Hoàn tiền nếu sản phẩm sai mô tả.
            </span>
            <span>
              <Truck size={16} />
              Giao tận nơi hoặc nhận tại cửa hàng.
            </span>
          </div>
        </div>
      </section>
      <section className="panel shop-card">
        <Photo
          src={store?.image || ""}
          alt={store?.name || "Cửa hàng"}
          className="shop-card-avatar"
        />
        <div className="shop-card-info">
          <Link href={`/cua-hang/${detail.storeId}`} className="shop-card-name">
            <StoreIcon size={16} />
            {store?.name || "Cửa hàng đối tác"}
          </Link>
          <div className="shop-card-stats">
            {store?.productCount !== undefined && (
              <span>
                <Package size={13} /> {store.productCount} sản phẩm
              </span>
            )}
            {store?.joinedAt && Number.isFinite(apiTime(store.joinedAt)) && (
              <span>
                <CalendarDays size={13} /> Tham gia{" "}
                {formatApiDate(store.joinedAt)}
              </span>
            )}
          </div>
        </div>
        <Link
          href={`/cua-hang/${detail.storeId}`}
          className="secondary shop-card-visit"
        >
          Xem cửa hàng
        </Link>
      </section>
      <section className="panel">
        <h2>Thông tin sản phẩm</h2>
        <dl className="spec-table">
          {detail.brand && (
            <div className="spec-row">
              <dt>Thương hiệu</dt>
              <dd>{detail.brand}</dd>
            </div>
          )}
          <div className="spec-row">
            <dt>Danh mục</dt>
            <dd>{detail.category}</dd>
          </div>
          {detail.unit && (
            <div className="spec-row">
              <dt>Đơn vị tính</dt>
              <dd>{detail.unit}</dd>
            </div>
          )}
          <div className="spec-row">
            <dt>Cửa hàng</dt>
            <dd>{store?.name || "Cửa hàng đối tác"}</dd>
          </div>
        </dl>
      </section>
      <section className="panel">
        <h2>Mô tả sản phẩm</h2>
        <p className="product-description">
          {detail.description ||
            "Người bán chưa cập nhật mô tả chi tiết cho sản phẩm này."}
        </p>
      </section>
      <section className="related-products">
        <ProductReviews
          key={detail.id}
          productId={detail.id}
          rating={detail.rating}
          reviewCount={detail.reviewCount}
        />
        <div className="section-heading">
          <div>
            <span className="eyebrow">CÓ THỂ BẠN CŨNG THÍCH</span>
            <h2>Sản phẩm cùng loại</h2>
          </div>
        </div>
        {products.some(
          (p) =>
            p.id !== detail.id &&
            p.categoryId === detail.categoryId &&
            p.price !== null,
        ) ? (
          <div className="product-grid">
            {products
              .filter(
                (p) =>
                  p.id !== detail.id &&
                  p.categoryId === detail.categoryId &&
                  p.price !== null,
              )
              .slice(0, 4)
              .map((p) => (
                <ProductCard key={p.id} p={p} />
              ))}
          </div>
        ) : (
          <p className="small">Chưa có sản phẩm cùng loại đang bán.</p>
        )}
      </section>
    </>
  ) : (
    <Empty
      title="Không tìm thấy sản phẩm"
      detail="Sản phẩm có thể đã ngừng bán."
    >
      <Link href="/" className="primary">
        Về khám phá
      </Link>
    </Empty>
  );
}
