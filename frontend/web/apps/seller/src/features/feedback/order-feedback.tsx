"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Modal } from "../../components/ui/modal";
import { list, num, raw, request, send } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { EvidenceInput } from "./evidence-input";
import { complaintTypes, reviewTags, uploadEvidence } from "./feedback-api";

export function OrderFeedback({
  orderId,
  itemId,
  reviewed,
  complaintPending,
  storeId,
}: {
  orderId: number;
  itemId: number;
  reviewed: boolean;
  complaintPending: boolean;
  storeId: number;
}) {
  const { session, refreshPrivate } = useMarketplace();
  const [mode, setMode] = useState<"review" | "complaint" | null>(null);
  const [busy, setBusy] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState({ review: false, complaint: false });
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
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (busy || !mode) return;
    setBusy(true);
    setError("");
    try {
      const hinhAnh = await uploadEvidence(form, mode === "review" ? "review-images" : "complaint-images");
      await send(
        mode === "review" ? "/api/reviews" : "/api/complaints",
        "POST",
        {
          maChiTietDonHang: itemId,
          tieuDe: String(form.get("title") || ""),
          noiDung: String(form.get("content") || "").trim(),
          ...(mode === "review"
            ? { soSao: Number(form.get("stars")), tags: form.getAll("tags") }
            : { loaiKhieuNai: form.get("type") }),
          hinhAnh,
        },
      );
      setSent((old) => ({ ...old, [mode]: true }));
      setMessage(
        mode === "review"
          ? "Đã gửi đánh giá sản phẩm."
          : "Đã gửi khiếu nại. Theo dõi kết quả tại mục Hỗ trợ.",
      );
      setMode(null);
      try {
        await refreshPrivate();
      } catch {
        setMessage("Đã gửi thành công. Hãy làm mới để cập nhật trạng thái.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gửi được thông tin.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="primary"
        disabled={busy || reviewed || sent.review}
        onClick={() => {
          setMode("review");
          setError("");
        }}
      >
        {reviewed || sent.review ? "Đã đánh giá sản phẩm" : "Đánh giá sản phẩm"}
      </button>
      <button
        type="button"
        className="secondary"
        disabled={busy || complaintPending || sent.complaint}
        onClick={() => {
          setMode("complaint");
          setError("");
        }}
      >
        {complaintPending || sent.complaint
          ? "Đã gửi khiếu nại"
          : "Gửi khiếu nại"}
      </button>
      <button
        type="button"
        className="secondary"
        disabled={reordering}
        onClick={reorder}
      >
        {reordering ? "Đang xử lý…" : "Mua lại"}
      </button>
      <Link href={`/cua-hang/${storeId}`} className="secondary">
        Liên hệ người bán
      </Link>
      {mode === "review" && (
        <Modal
          title="Đánh giá sản phẩm đã nhận"
          onClose={() => {
            if (!busy) setMode(null);
          }}
        >
          <form className="feedback-form" onSubmit={submit}>
            <fieldset className="star-picker">
              <legend>Số sao</legend>
              {[1, 2, 3, 4, 5].map((stars) => (
                <label key={stars}>
                  <input type="radio" name="stars" value={stars} required />
                  {stars} ★
                </label>
              ))}
            </fieldset>
            <fieldset className="tag-picker">
              <legend>Bạn hài lòng về điều gì? (không bắt buộc)</legend>
              {Object.entries(reviewTags).map(([value, text]) => (
                <label key={value}>
                  <input type="checkbox" name="tags" value={value} />
                  {text}
                </label>
              ))}
            </fieldset>
            <label className="field">
              Tiêu đề
              <input name="title" maxLength={150} />
            </label>
            <label className="field">
              Nội dung
              <textarea name="content" maxLength={2000} required />
            </label>
            <EvidenceInput />
            {error && (
              <p className="warning" role="alert">
                {error}
              </p>
            )}
            <div className="toolbar">
              <button className="primary" disabled={busy}>
                {busy ? "Đang gửi…" : "Gửi"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setMode(null)}
              >
                Hủy
              </button>
            </div>
          </form>
        </Modal>
      )}
      {(mode === "complaint" || message) && (
        <div className="order-feedback-expand">
          {mode === "complaint" && (
            <form className="feedback-form" onSubmit={submit}>
              <h3>Khiếu nại sản phẩm đã nhận</h3>
              <label className="field">
                Vấn đề gặp phải
                <select name="type" required>
                  {Object.entries(complaintTypes).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Tiêu đề
                <input name="title" maxLength={150} required />
              </label>
              <label className="field">
                Nội dung
                <textarea name="content" maxLength={2000} required />
              </label>
              <EvidenceInput required />
              {error && (
                <p className="warning" role="alert">
                  {error}
                </p>
              )}
              <div className="toolbar">
                <button className="primary" disabled={busy}>
                  {busy ? "Đang gửi…" : "Gửi"}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setMode(null)}
                >
                  Đóng
                </button>
              </div>
            </form>
          )}
          {message && <p role="status">{message}</p>}
        </div>
      )}
    </>
  );
}
