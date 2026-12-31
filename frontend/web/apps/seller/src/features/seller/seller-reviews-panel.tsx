import { SellerPageHeader } from "../../components/ui/seller-page-header";
import { Pagination } from "../../components/ui/pagination";
"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ImageIcon, Package, Search, Star } from "lucide-react";
import { list, num, raw, request, str, formatApiDate, type Raw } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { Photo } from "../../components/ui/photo";
import "./seller-reviews.css";

const PAGE_SIZE = 10;
const RATINGS = [5, 4, 3, 2, 1];
const TAG_LABEL: Record<string, string> = { CHAT_LUONG: "Chất lượng", DONG_GOI: "Đóng gói", VAN_CHUYEN: "Vận chuyển" };
const count = (value: unknown) => num(value).toLocaleString("vi-VN");

function ProductImage({ product }: { product: Raw }) {
  return <span className="sr-product-image"><Photo src={str(product.hinhAnh)} alt={str(product.tenSanPham)} /></span>;
}
function RatingStars({ rating }: { rating: number }) {
  return <span className="review-stars" role="img" aria-label={`${rating} trên 5 sao`}>{RATINGS.map((_, index) => <Star size={15} key={index} fill={index < rating ? "currentColor" : "none"} aria-hidden />)}</span>;
}
function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="sr-state" role="alert"><p>{message}</p><button type="button" className="secondary" onClick={retry}>Thử lại</button></div>;
}

function ProductReviewDetail({ storeId, product, onBack }: { storeId: number; product: Raw; onBack: () => void }) {
  const [stars, setStars] = useState(0);
  const [hasMedia, setHasMedia] = useState(false);
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Raw[]>([]);
  const [summary, setSummary] = useState(product);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    let alive = true;
    setLoading(true); setError("");
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort, hasMedia: String(hasMedia) });
    if (stars) params.set("stars", String(stars));
    request(`/api/stores/${storeId}/review-products/${num(product.maSanPham)}?${params}`)
      .then(value => {
        if (!alive) return;
        const data = raw(value);
        const nextTotal = num(data.total);
        if (page > 1 && page > Math.max(1, Math.ceil(nextTotal / PAGE_SIZE))) { setPage(Math.max(1, Math.ceil(nextTotal / PAGE_SIZE))); return; }
        setItems(list(data.items)); setTotal(nextTotal);
        setSummary(data.summary ? raw(data.summary) : { ...product, average: 0, total: 0, star1: 0, star2: 0, star3: 0, star4: 0, star5: 0 });
      })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : "Không tải được đánh giá."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [storeId, product, stars, hasMedia, sort, page, retry]);

  return <>
    <nav className="sr-breadcrumb" aria-label="Đường dẫn"><button type="button" onClick={onBack}><ArrowLeft size={15} aria-hidden />Đánh giá</button><span aria-hidden>/</span><span aria-current="page">{str(product.tenSanPham)}</span></nav>
    <div className="sr-detail-product"><ProductImage product={product} /><div><h2 ref={heading} tabIndex={-1}>{str(product.tenSanPham)}</h2><p className="small">{str(product.maSKU) ? `SKU: ${str(product.maSKU)}` : `Mã sản phẩm: ${num(product.maSanPham)}`}</p></div></div>
    <div className="sr-summary" aria-label="Tổng quan đánh giá sản phẩm">
      <div className="sr-score"><div><strong>{num(summary.average).toFixed(1)}</strong><span> / 5</span></div><RatingStars rating={Math.round(num(summary.average))} /><span>{count(summary.total)} đánh giá</span></div>
      <div className="sr-distribution">{RATINGS.map(rating => {
        const amount = num(summary[`star${rating}`]);
        return <div className="sr-distribution-row" key={rating}><span>{rating}<Star size={12} fill="currentColor" aria-hidden /></span><progress max={Math.max(1, num(summary.total))} value={amount} aria-label={`${rating} sao: ${amount} đánh giá`} /><span>{count(amount)}</span></div>;
      })}</div>
    </div>
    <div className="sr-detail-toolbar">
      <div className="reviews-star-filters" role="group" aria-label="Lọc đánh giá theo số sao">{[0, ...RATINGS].map(rating => <button type="button" key={rating} className={`reviews-star-tab${stars === rating ? " selected" : ""}`} aria-pressed={stars === rating} onClick={() => { setStars(rating); setPage(1); }}>{rating ? `${rating}★` : "Tất cả"}<span>{count(rating ? summary[`star${rating}`] : summary.total)}</span></button>)}</div>
      <div className="sr-detail-options"><label className="sr-media-filter"><input type="checkbox" checked={hasMedia} onChange={event => { setHasMedia(event.target.checked); setPage(1); }} /><ImageIcon size={15} aria-hidden />Có hình ảnh/video</label>
        <select aria-label="Sắp xếp đánh giá" value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option><option value="highest">Điểm cao nhất</option><option value="lowest">Điểm thấp nhất</option></select>
      </div>
    </div>
    <div aria-busy={loading}>
      {loading ? <p className="sr-state" role="status">Đang tải đánh giá…</p> : error ? <LoadError message={error} retry={() => setRetry(v => v + 1)} /> : !items.length ? <div className="sr-state"><p>{num(summary.total) ? "Không có đánh giá phù hợp với bộ lọc." : "Sản phẩm chưa có đánh giá."}</p></div> : <>
        <ul className="reviews-list sr-detail-reviews">{items.map(review => <li key={num(review.maDanhGia)} className="review-row">
          <div className="review-row-head"><b>{str(review.tenKhachHang) || "Khách hàng"}</b><small>{formatApiDate(review.thoiGian)}</small></div>
          <RatingStars rating={num(review.soSao)} />
          {!!str(review.tieuDe) && <p className="review-title">{str(review.tieuDe)}</p>}
          {!!str(review.noiDung) && <p className="review-content">{str(review.noiDung)}</p>}
          {list(review.media).length > 0 && <div className="sr-review-media">{list(review.media).map((media, index) => str(media.loaiMedia) === "VIDEO"
            ? <video key={index} src={str(media.url)} controls preload="metadata" aria-label={`Video đánh giá ${index + 1}`} />
            : <a key={index} href={str(media.url)} target="_blank" rel="noopener noreferrer"><img src={str(media.url)} alt={`Ảnh đánh giá ${index + 1}`} loading="lazy" /></a>)}</div>}
          {Array.isArray(review.tags) && review.tags.length > 0 && <div className="review-tags">{review.tags.map((tag: unknown) => <span key={String(tag)} className="review-tag">{TAG_LABEL[String(tag)] || String(tag)}</span>)}</div>}
        </li>)}</ul>
        <Pagination currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} unit="đánh giá" />
      </>}
    </div>
  </>;
}

export function SellerReviewsPanel() {
  const { sellerStore, session } = useMarketplace();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("most");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Raw[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<Raw | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const lastProduct = useRef<number | null>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!selected && lastProduct.current !== null) root.current?.querySelector<HTMLButtonElement>(`[data-review-product="${lastProduct.current}"]`)?.focus();
  }, [selected]);
  useEffect(() => {
    if (!sellerStore || !session) { setLoading(false); return; }
    let alive = true;
    setLoading(true); setError("");
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ search: query.trim(), sort, page: String(page), pageSize: String(PAGE_SIZE) });
      request(`/api/stores/${sellerStore}/review-products?${params}`)
        .then(value => {
          if (!alive) return;
          const data = raw(value); const nextTotal = num(data.total);
          if (page > 1 && page > Math.max(1, Math.ceil(nextTotal / PAGE_SIZE))) { setPage(Math.max(1, Math.ceil(nextTotal / PAGE_SIZE))); return; }
          setItems(list(data.items)); setTotal(nextTotal);
        })
        .catch(e => { if (alive) setError(e instanceof Error ? e.message : "Không tải được danh sách sản phẩm."); })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [sellerStore, session, query, sort, page, retry]);

  return <section className={selected ? "panel seller-product-reviews" : "seller-product-reviews"} ref={root}>
    {selected ? <ProductReviewDetail key={`${sellerStore}-${num(selected.maSanPham)}`} storeId={num(sellerStore)} product={selected} onBack={() => setSelected(null)} /> : <>
      <SellerPageHeader title="Đánh giá sản phẩm" description="Theo dõi điểm đánh giá và phản hồi của khách hàng theo từng sản phẩm." />
      <div className="sr-products-toolbar"><div className="sr-product-search"><Search size={17} aria-hidden /><input type="search" aria-label="Tìm kiếm sản phẩm theo tên hoặc SKU" placeholder="Tìm kiếm sản phẩm..." value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></div>
        <label className="sr-sort"><span>Sắp xếp</span><select aria-label="Sắp xếp sản phẩm" value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="most">Nhiều đánh giá nhất</option><option value="least">Ít đánh giá nhất</option><option value="highest">Điểm cao nhất</option><option value="lowest">Điểm thấp nhất</option><option value="latest">Mới có đánh giá</option></select></label>
      </div>
      <div aria-busy={loading}>{loading ? <p className="sr-state" role="status">Đang tải sản phẩm…</p> : error ? <LoadError message={error} retry={() => setRetry(v => v + 1)} /> : !items.length ? <div className="sr-state"><Package size={30} aria-hidden /><h3>{query.trim() ? "Không tìm thấy sản phẩm" : "Chưa có sản phẩm được đánh giá"}</h3><p>{query.trim() ? "Thử tìm bằng tên hoặc SKU khác." : "Các sản phẩm có đánh giá của khách hàng sẽ xuất hiện tại đây."}</p></div> : <>
        <div className="sr-products-table-wrap"><table className="sr-products-table"><caption className="sr-only">Danh sách sản phẩm được đánh giá</caption><thead><tr><th scope="col">Sản phẩm</th><th scope="col">Đánh giá</th><th scope="col">Tổng</th><th scope="col">Thao tác</th></tr></thead><tbody>{items.map(product => <tr key={num(product.maSanPham)}>
          <td><div className="sr-product-cell"><ProductImage product={product} /><div><b>{str(product.tenSanPham)}</b><small>{str(product.maSKU) ? `SKU: ${str(product.maSKU)}` : `Mã sản phẩm: ${num(product.maSanPham)}`}</small></div></div></td>
          <td><span className="sr-table-rating"><Star size={15} fill="currentColor" aria-hidden /><b>{num(product.average).toFixed(1)}</b><span>/ 5</span></span></td>
          <td><span className="sr-review-count">{count(product.total)}<small>đánh giá</small></span></td>
          <td><button type="button" className="sr-view-reviews" data-review-product={num(product.maSanPham)} aria-label={`Xem đánh giá ${str(product.tenSanPham)}`} onClick={() => { lastProduct.current = num(product.maSanPham); setSelected(product); }}>Xem đánh giá<ArrowRight size={15} aria-hidden /></button></td>
        </tr>)}</tbody></table></div>
        <Pagination currentPage={page} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} unit="sản phẩm" />
      </>}</div>
    </>}
  </section>;
}
