"use client";
import { useState } from "react";
import Link from "next/link";
import { list, num, raw, request, send } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { ComplaintForm } from "./complaint-form";
import { ReviewForm } from "./review-form";

export function OrderFeedback({
  orderId,
  itemId,
  reviewed,
  complaintPending,
  itemCount = 0,
  complaintCount = 0,
  productName,
  productImage,
  onComplaintSent,
  showReorder = false,
}: {
  orderId: number;
  itemId: number;
  reviewed: boolean;
  complaintPending: boolean;
  // The order has several products, each of which can have its own complaint.
  // How many products the order has and how many of them already have a complaint (each product: once).
  itemCount?: number;
  complaintCount?: number;
  // Shown at the top of the review form so the buyer sees which product they are rating.
  productName?: string;
  productImage?: string;
  onComplaintSent?: () => void;
  showReorder?: boolean;
}) {
  const { session, refreshPrivate } = useMarketplace();
  const [mode, setMode] = useState<"review" | "complaint" | null>(null);
  const [reordering, setReordering] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState({ review: false, complaint: false });
  // A complaint just sent counts at once, before the list reloads; once the list catches up it is not counted twice.
  const [justSent, setJustSent] = useState({ base: 0, n: 0 });
  const complained = complaintCount > justSent.base ? complaintCount : complaintCount + justSent.n;
  // One complaint per product: a single-product order is done after one; a larger order once every product has one.
  const allComplained =
    itemCount > 0 ? complained >= itemCount : complaintPending || sent.complaint;
  if (session?.role !== "Buyer") return null;
  async function reorder() {
    if (reordering) return;
    setReordering(true);
    setError("");
    try {
      const detail = raw(await request(`/api/orders/${orderId}`));
      const items = list(detail.items ?? detail.details);
      let added = 0;
      for (const item of items) {
        const maSanPham = num(item.maSanPham);
        if (!maSanPham) continue;
        try {
          const product = raw(await request(`/api/products/${maSanPham}`));
          const availableLots = list(product.lots).filter(
            (l) => num(l.soLuongTon) > 0,
          );
          if (!availableLots.length) continue;
          const lot = [...availableLots].sort(
            (a, b) => num(raw(a.price).giaBan) - num(raw(b.price).giaBan),
          )[0];
          if (!lot) continue;
          const qty = Math.min(num(item.soLuong) || 1, num(lot.soLuongTon));
          if (qty <= 0) continue;
          await send("/api/cart/items", "PUT", {
            maLo: num(lot.maLo),
            soLuong: qty,
          });
          added++;
        } catch {
          // Sản phẩm này hiện không còn bán được — bỏ qua, thử sản phẩm tiếp theo.
        }
      }
      if (added > 0) {
        window.location.href = "/gio-hang";
      } else {
        setError("Các sản phẩm trong đơn này hiện không còn hàng để mua lại.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mua lại được đơn hàng.");
    } finally {
      setReordering(false);
    }
  }
  return (
    <>
      {!(reviewed || sent.review) && <button
        type="button"
        className="primary"
        disabled={reviewed || sent.review}
        onClick={() => {
          setMode("review");
          setError("");
        }}
      >
        {reviewed || sent.review ? "Đã đánh giá sản phẩm" : "Đánh giá sản phẩm"}
      </button>}
      {!allComplained && <button
        type="button"
        className="secondary"
        disabled={allComplained}
        onClick={() => {
          setMode("complaint");
          setError("");
        }}
      >
        {allComplained
          ? "Đã gửi yêu cầu đổi trả/hoàn tiền"
          : complained > 0 && itemCount > 1
            ? `Yêu cầu đổi trả/hoàn tiền (${complained}/${itemCount} sản phẩm đã gửi)`
            : "Yêu cầu đổi trả/hoàn tiền"}
      </button>}
      {showReorder && (
        <button
          type="button"
          className="secondary"
          disabled={reordering}
          onClick={reorder}
        >
          {reordering ? "Đang xử lý…" : "Mua lại"}
        </button>
      )}
      {mode === "review" && (
        <ReviewForm
          itemId={itemId}
          productName={productName}
          productImage={productImage}
          onClose={() => setMode(null)}
          onSent={() => {
            setSent((old) => ({ ...old, review: true }));
            setMessage("Cảm ơn bạn! Đánh giá đã được gửi.");
            setMode(null);
            void refreshPrivate().catch(() => {
              setMessage("Đã gửi thành công. Hãy làm mới để cập nhật trạng thái.");
            });
          }}
        />
      )}
      {mode === "complaint" && (
        <ComplaintForm
          orderId={orderId}
          defaultItemId={itemId}
          onClose={() => setMode(null)}
          onSent={(text) => {
            setSent((old) => ({ ...old, complaint: true }));
            setMessage(text);
            setJustSent({ base: complaintCount, n: 1 });
            onComplaintSent?.();
            void refreshPrivate().catch(() => {
              setMessage("Đã gửi thành công. Hãy làm mới để cập nhật trạng thái.");
            });
          }}
        />
      )}
      {error && !mode && (
        <div className="order-feedback-expand">
          <p className="warning" role="alert">
            {error}
          </p>
        </div>
      )}
      {message && mode !== "review" && (
        <div className="order-feedback-expand">
          <p role="status">
            {message}{" "}
            {sent.complaint && (
              <Link href="/ho-tro" className="text-button">
                Xem yêu cầu và khiếu nại của tôi
              </Link>
            )}
          </p>
        </div>
      )}
    </>
  );
}
