"use client";
import { Clock, Heart, Plus, Star, Store as StoreIcon } from "lucide-react";
import Link from "next/link";
import { Photo } from "../../components/ui/photo";
import { type Product, compactCount, money } from "../../lib/api";
import { expiryTag } from "../../lib/expiry";
import { useMarketplace } from "../shared/marketplace-provider";
import { DealTemperature } from "./deal-temperature";

export function ProductCard({
  p,
  storeName,
}: {
  p: Product;
  storeName?: string;
}) {
  const { favorites, favorite, stores } = useMarketplace();

  // Match the lot used for the displayed selling price.
  const pricedLot = [...p.lots].sort((a, b) => a.price - b.price)[0];
  const expiry = expiryTag(pricedLot?.expiry);

  return (
    <article className="product-card">
      <div className="product-photo">
        <Link href={`/san-pham/${p.id}`}>
          <Photo src={p.image} alt={p.name} />
        </Link>
        {p.discount > 0 && (
          <span className="discount">−{Math.round(p.discount)}%</span>
        )}
        <button
          className={`favorite ${favorites.includes(p.id) ? "saved" : ""}`}
          aria-label={favorites.includes(p.id) ? "Bỏ yêu thích" : "Yêu thích"}
          onClick={() => favorite(p.id)}
        >
          <Heart
            size={18}
            fill={favorites.includes(p.id) ? "currentColor" : "none"}
          />
        </button>
        <span
          className={`expiry expiry--${expiry.tone}`}
          title="Hạn sử dụng của lô hàng có giá đang hiển thị"
        >
          <Clock size={13} aria-hidden="true" />
          {expiry.text.includes(" · ") ? (
            <>
              <span className="expiry-prefix">
                {expiry.text.split(" · ")[0]} ·{" "}
              </span>
              {expiry.text.split(" · ").slice(1).join(" · ")}
            </>
          ) : (
            expiry.text
          )}
        </span>
      </div>
      <div className="product-body">
        <div className="card-meta-row">
          <span className="product-category-tag">{p.category}</span>
          <DealTemperature discount={p.discount} expiryTone={expiry.tone} />
        </div>
        <Link
          href={`/san-pham/${p.id}`}
          className="product-name"
          title={p.name}
        >
          {p.name}
        </Link>
        <p className="card-stats">
          <span
            className="card-stat card-stat--rating"
            title={
              p.reviewCount > 0
                ? `${p.rating.toFixed(1)}/5 từ ${p.reviewCount} đánh giá`
                : "Chưa có đánh giá"
            }
          >
            <Star
              size={13}
              fill={p.reviewCount > 0 ? "currentColor" : "none"}
              aria-hidden="true"
            />
            {p.reviewCount > 0 ? p.rating.toFixed(1) : "Chưa có đánh giá"}
          </span>
          <span className="card-stat">Đã bán {compactCount(p.soldCount)}</span>
        </p>
        {pricedLot && pricedLot.stock > 0 && pricedLot.stock <= 5 && (
          <span className="stock-urgent">
            Chỉ còn {pricedLot.stock} sản phẩm
          </span>
        )}
        <div className="price-row">
          <div className="price-lockup">
            <strong>
              {p.price !== null ? money(p.price) : "Chưa có giá bán"}
            </strong>
            {p.price !== null && p.price < p.original && (
              <del>{money(p.original)}</del>
            )}
          </div>
          <Link
            href={`/san-pham/${p.id}`}
            className="add-button"
            aria-label={`Xem chi tiết ${p.name} để thêm vào giỏ`}
          >
            <Plus size={14} aria-hidden="true" />
            <span className="add-button-text">Mua ngay</span>
          </Link>
        </div>
        <p className="store-name">
          <StoreIcon size={13} />
          <Link href={`/cua-hang/${p.storeId}`}>
            {storeName ||
              stores.find((x) => x.id === p.storeId)?.name ||
              "Cửa hàng đối tác"}
          </Link>
        </p>
      </div>
    </article>
  );
}
