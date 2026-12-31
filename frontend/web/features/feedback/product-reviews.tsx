"use client";
import { Pagination } from "../../packages/shared/pagination";
import {
  BadgeCheck,
  Flag,
  ImageIcon,
  Star,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Photo } from "../../components/ui/photo";
import { ListSkeleton } from "../../components/ui/skeleton";
import {
  formatApiDate,
  list,
  num,
  request,
  send,
  str,
  type Raw,
} from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { reviewTags } from "./feedback-api";
import {
  REVIEWS_PER_PAGE,
  paginateReviews,
} from "./review-pagination";

const STAR_INDICES = [0, 1, 2, 3, 4];

export function ProductReviews({
  productId,
  rating,
  reviewCount,
}: {
  productId: number;
  rating?: number;
  reviewCount?: number;
}) {
  const { session, setAuth } = useMarketplace();
  const [reviews, setReviews] = useState<Raw[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);
  const [starFilter, setStarFilter] = useState(0);
  const [mediaOnly, setMediaOnly] = useState(false);
  const [page, setPage] = useState(1);
  const sectionRef = useRef<HTMLElement | null>(null);
  const queryKey = `${productId}:${starFilter}:${mediaOnly}:${reload}`;
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ productId: String(productId) });
    if (starFilter) params.set("stars", String(starFilter));
    if (mediaOnly) params.set("hasMedia", "true");
    request(`/api/reviews?${params}`)
      .then((result) => {
        if (active) {
          setReviews(list(result));
          setError("");
        }
      })
      .catch((e) => {
        if (active) {
          setReviews([]);
          setError(e.message);
        }
      })
      .finally(() => {
        if (active) setLoadedKey(queryKey);
      });
    return () => {
      active = false;
    };
  }, [productId, starFilter, mediaOnly, reload, queryKey]);

  const paged = paginateReviews(reviews, page, REVIEWS_PER_PAGE);

  const summaryCount =
    reviewCount ??
    (!starFilter && !mediaOnly && !loading ? reviews.length : 0);
  const summaryRating =
    rating && rating > 0
      ? rating
      : !starFilter && !mediaOnly && !loading && reviews.length > 0
        ? reviews.reduce((sum, item) => sum + num(item.soSao), 0) /
          reviews.length
        : 0;

  function selectStarFilter(nextStars: number) {
    setStarFilter(nextStars);
    setPage(1);
    setReport(0);
  }

  function toggleMediaOnly() {
    setMediaOnly((prev) => !prev);
    setPage(1);
    setReport(0);
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    setReport(0);
    const el = sectionRef.current;
    if (el && el.getBoundingClientRect().top < 80) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await send(`/api/reviews/${report}/reports`, "POST", {
        lyDo: String(form.get("reason") || "").trim(),
      });
      setReport(0);
      setMessage(
        "Đã gửi báo cáo cho quản trị viên. Bạn có thể theo dõi ở mục Hỗ trợ.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gửi được báo cáo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={sectionRef} className="panel feedback-section pr-section">
      <div className="pr-head">
        <h2>Đánh giá từ người đã mua</h2>
        {summaryCount > 0 && summaryRating > 0 && (
          <div
            className="pr-summary"
            aria-label={`Điểm trung bình ${summaryRating.toFixed(1)} trên 5 từ ${summaryCount} đánh giá`}
          >
            <Star size={15} fill="currentColor" aria-hidden="true" />
            <strong>{summaryRating.toFixed(1)}</strong>
            <span>/ 5</span>
            <span className="pr-summary-sep" aria-hidden="true">
              ·
            </span>
            <span>{summaryCount.toLocaleString("vi-VN")} đánh giá</span>
          </div>
        )}
      </div>

      <div
        className="chip-group review-filters pr-filters"
        role="group"
        aria-label="Lọc đánh giá"
      >
        <button
          type="button"
          className={starFilter === 0 ? "chip selected" : "chip"}
          aria-pressed={starFilter === 0}
          onClick={() => selectStarFilter(0)}
        >
          Tất cả
        </button>
        {[5, 4, 3, 2, 1].map((stars) => (
          <button
            type="button"
            key={stars}
            className={starFilter === stars ? "chip selected" : "chip"}
            aria-pressed={starFilter === stars}
            onClick={() => selectStarFilter(stars)}
          >
            <span>{stars}</span>
            <Star
              size={12}
              fill="currentColor"
              className="pr-chip-star"
              aria-hidden="true"
            />
          </button>
        ))}
        <button
          type="button"
          className={mediaOnly ? "chip selected" : "chip"}
          aria-pressed={mediaOnly}
          onClick={toggleMediaOnly}
        >
          <ImageIcon size={13} aria-hidden="true" />
          Có ảnh/video
        </button>
      </div>

      {message && (
        <p className="pr-status" role="status">
          {message}
        </p>
      )}

      {loading ? (
        <ListSkeleton rows={REVIEWS_PER_PAGE} label="Đang tải đánh giá" />
      ) : !reviews.length && !error ? (
        <div className="pr-empty">
          <p>
            {starFilter || mediaOnly
              ? "Chưa có đánh giá phù hợp với bộ lọc."
              : "Sản phẩm chưa có đánh giá từ người mua."}
          </p>
        </div>
      ) : (
        <div className="pr-list">
          {paged.items.map((review) => {
            const reviewId = num(review.maDanhGia);
            const stars = Math.max(0, Math.min(5, Math.round(num(review.soSao))));
            const dateLabel = formatApiDate(review.thoiGian);
            const title = str(review.tieuDe).trim();
            const content = str(review.noiDung).trim();
            const tags = Array.isArray(review.tags)
              ? (review.tags as unknown[])
                  .map((tag) => String(tag).trim())
                  .filter(Boolean)
              : [];
            const media = Array.isArray(review.media)
              ? (review.media as Raw[])
              : [];

            return (
              <article className="feedback-card pr-card" key={reviewId}>
                <div className="pr-card-head">
                  <div className="pr-card-rating">
                    <span
                      className="pr-stars"
                      role="img"
                      aria-label={`${stars} trên 5 sao`}
                    >
                      {STAR_INDICES.map((index) => (
                        <Star
                          key={index}
                          size={15}
                          className={
                            index < stars ? "pr-star is-filled" : "pr-star"
                          }
                          fill={index < stars ? "currentColor" : "none"}
                          aria-hidden="true"
                        />
                      ))}
                    </span>
                    <span className="pr-verified">
                      <BadgeCheck size={13} aria-hidden="true" />
                      Đã mua hàng
                    </span>
                  </div>
                  {dateLabel && <span className="pr-date">{dateLabel}</span>}
                </div>

                {tags.length > 0 && (
                  <div className="pr-tags">
                    {tags.map((tag) => (
                      <span className="review-tag-chip" key={tag}>
                        {reviewTags[tag] || tag}
                      </span>
                    ))}
                  </div>
                )}

                {title && <h3 className="pr-title">{title}</h3>}
                {content && (
                  <p className="feedback-content pr-content">{content}</p>
                )}

                {media.length > 0 && (
                  <div className="feedback-images pr-media">
                    {media.map((m, i) =>
                      str(m.loaiMedia) === "VIDEO" ? (
                        <video
                          key={i}
                          src={str(m.url)}
                          controls
                          preload="metadata"
                        />
                      ) : (
                        <a
                          key={i}
                          href={str(m.url)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Photo
                            src={str(m.url)}
                            alt={`Ảnh đánh giá ${i + 1}`}
                          />
                        </a>
                      ),
                    )}
                  </div>
                )}

                {(!session || session.role === "Buyer") && (
                  <div className="pr-card-actions">
                    <button
                      type="button"
                      className="text-button pr-report-btn"
                      onClick={() => {
                        if (!session) setAuth("login");
                        else {
                          setReport(report === reviewId ? 0 : reviewId);
                          setMessage("");
                        }
                      }}
                    >
                      <Flag size={12} aria-hidden="true" />
                      {report === reviewId
                        ? "Đóng biểu mẫu báo cáo"
                        : "Báo cáo đánh giá"}
                    </button>
                  </div>
                )}

                {report === reviewId && (
                  <form onSubmit={submit} className="feedback-form pr-report-form">
                    <label className="field">
                      Lý do báo cáo đánh giá #{reviewId}
                      <textarea
                        name="reason"
                        maxLength={1000}
                        placeholder="Mô tả nội dung không phù hợp hoặc sai sự thật…"
                        required
                      />
                    </label>
                    <div className="pr-report-actions">
                      <button type="submit" className="primary" disabled={busy}>
                        Gửi quản trị viên
                      </button>
                      <button
                        className="text-button"
                        type="button"
                        disabled={busy}
                        onClick={() => setReport(0)}
                      >
                        Hủy
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!loading && paged.total > 0 && (
        <Pagination currentPage={paged.page} totalItems={paged.total} pageSize={REVIEWS_PER_PAGE} onPageChange={changePage} unit="đánh giá" />
      )}

      {error && !loading && (
        <p role="alert" className="warning pr-error">
          {error}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => setReload((n) => n + 1)}
          >
            Thử lại
          </button>
        </p>
      )}
    </section>
  );
}
