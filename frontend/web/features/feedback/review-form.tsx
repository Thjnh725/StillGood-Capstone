"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ImagePlus, Star, X } from "lucide-react";
import { Modal } from "../../components/ui/modal";
import { Photo } from "../../components/ui/photo";
import { send } from "../../lib/api";
import { validateEvidence } from "./evidence-validation";
import { reviewTags, uploadEvidence } from "./feedback-api";

const MAX_FILES = 5;
const MAX_CONTENT = 2000;
const MAX_TITLE = 150;
// What each number of stars means, shown next to the stars so the choice reads in words.
const STAR_WORDS = ["", "Rất tệ", "Chưa hài lòng", "Bình thường", "Hài lòng", "Tuyệt vời"];

type Errors = { stars?: string; content?: string; files?: string };

export function ReviewForm({
  itemId,
  productName,
  productImage,
  onClose,
  onSent,
}: {
  itemId: number;
  productName?: string;
  productImage?: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  const previews = useMemo(
    () =>
      files.map((file) => ({
        file,
        url: file.type.startsWith("image/") ? URL.createObjectURL(file) : "",
      })),
    [files],
  );
  useEffect(
    () => () => {
      previews.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    },
    [previews],
  );

  const clear = (key: keyof Errors) =>
    setErrors((old) => {
      if (!old[key]) return old;
      const copy = { ...old };
      delete copy[key];
      return copy;
    });

  function pick(picked: FileList | null) {
    if (!picked?.length) return;
    const next = [...files, ...Array.from(picked)];
    try {
      if (next.length > MAX_FILES) throw new Error(`Tối đa ${MAX_FILES} tệp.`);
      validateEvidence(next);
      setFiles(next);
      clear("files");
    } catch (e) {
      setErrors((old) => ({
        ...old,
        files: e instanceof Error ? e.message : "Tệp không hợp lệ.",
      }));
    }
  }

  function toggleTag(value: string) {
    setTags((old) =>
      old.includes(value) ? old.filter((t) => t !== value) : [...old, value],
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const found: Errors = {};
    if (stars < 1 || stars > 5) found.stars = "Vui lòng chọn số sao cho sản phẩm.";
    if (!content.trim()) found.content = "Vui lòng viết vài dòng nhận xét về sản phẩm.";
    setFailure("");
    if (found.stars || found.content) {
      setErrors(found);
      return;
    }
    setBusy(true);
    try {
      const upload = new FormData();
      files.forEach((file) => upload.append("images", file));
      const hinhAnh = await uploadEvidence(upload, "review-images");
      await send("/api/reviews", "POST", {
        maChiTietDonHang: itemId,
        tieuDe: title.trim(),
        noiDung: content.trim(),
        soSao: stars,
        tags,
        hinhAnh,
      });
      onSent();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Không gửi được đánh giá. Vui lòng thử lại.");
      setBusy(false);
    }
  }

  const shown = hover || stars;

  return (
    <Modal title="Đánh giá sản phẩm" onClose={() => !busy && onClose()}>
      <form noValidate onSubmit={submit} className="cd rv-form">
        {productName && (
          <div className="rv-product">
            <Photo src={productImage ?? ""} alt="" className="rv-product-photo" />
            <div>
              <b>{productName}</b>
              <span>Chia sẻ cảm nhận để giúp người mua khác chọn hàng tốt hơn.</span>
            </div>
          </div>
        )}

        <div className={"rv-block" + (errors.stars ? " invalid" : "")}>
          <div className="cd-label" id="rv-stars-label">
            Chất lượng sản phẩm
          </div>
          <div className="rv-stars-row">
            <div
              className="rv-stars"
              role="radiogroup"
              aria-labelledby="rv-stars-label"
              onMouseLeave={() => setHover(0)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <label
                  key={n}
                  className={"rv-star" + (n <= shown ? " on" : "")}
                  onMouseEnter={() => setHover(n)}
                >
                  <input
                    type="radio"
                    name="stars"
                    value={n}
                    checked={stars === n}
                    onChange={() => {
                      setStars(n);
                      clear("stars");
                    }}
                    aria-label={`${n} sao – ${STAR_WORDS[n]}`}
                  />
                  <Star aria-hidden="true" />
                </label>
              ))}
            </div>
            <span className={"rv-star-word" + (shown ? "" : " rv-star-word-empty")}>
              {shown ? STAR_WORDS[shown] : "Chọn số sao"}
            </span>
          </div>
          {errors.stars && (
            <p className="cd-error" role="alert">
              {errors.stars}
            </p>
          )}
        </div>

        <div className="rv-block">
          <div className="cd-label" id="rv-tags-label">
            Bạn hài lòng về điều gì? <small>(không bắt buộc)</small>
          </div>
          <div className="rv-tags" role="group" aria-labelledby="rv-tags-label">
            {Object.entries(reviewTags).map(([value, text]) => (
              <label key={value} className={"rv-tag" + (tags.includes(value) ? " on" : "")}>
                <input
                  type="checkbox"
                  name="tags"
                  value={value}
                  checked={tags.includes(value)}
                  onChange={() => toggleTag(value)}
                />
                {text}
              </label>
            ))}
          </div>
        </div>

        <div className="cd-field">
          <label className="cd-label" htmlFor="rv-title">
            Tiêu đề <small>(không bắt buộc)</small>
          </label>
          <input
            id="rv-title"
            type="text"
            maxLength={MAX_TITLE}
            placeholder="Ví dụ: Hàng còn tươi, đóng gói cẩn thận"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className={"cd-field" + (errors.content ? " invalid" : "")}>
          <label className="cd-label" htmlFor="rv-content">
            Nhận xét
          </label>
          <textarea
            id="rv-content"
            maxLength={MAX_CONTENT}
            placeholder="Sản phẩm có đúng mô tả không? Hạn sử dụng, chất lượng, đóng gói thế nào?"
            value={content}
            aria-invalid={!!errors.content}
            onChange={(e) => {
              setContent(e.target.value);
              clear("content");
            }}
          />
          <div className="rv-under">
            {errors.content ? (
              <p className="cd-error" role="alert">
                {errors.content}
              </p>
            ) : (
              <span />
            )}
            <span className="rv-count">
              {content.length}/{MAX_CONTENT}
            </span>
          </div>
        </div>

        <div className={"cd-field" + (errors.files ? " invalid" : "")}>
          <div className="cd-label">
            Ảnh/video thực tế <small>(không bắt buộc, tối đa {MAX_FILES} tệp)</small>
          </div>
          <div className="rv-files">
            {previews.map((p, i) => (
              <div className="cd-thumb" key={`${p.file.name}-${i}`}>
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt={p.file.name} />
                ) : (
                  <span className="cd-thumb-video">▶ Video</span>
                )}
                <button
                  type="button"
                  aria-label={`Bỏ ${p.file.name}`}
                  disabled={busy}
                  onClick={() => setFiles(files.filter((_, n) => n !== i))}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
            {files.length < MAX_FILES && (
              <label className="rv-add">
                <input
                  type="file"
                  multiple
                  hidden
                  disabled={busy}
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  onChange={(e) => {
                    pick(e.target.files);
                    e.target.value = "";
                  }}
                />
                <ImagePlus aria-hidden="true" />
                <span>Thêm ảnh</span>
              </label>
            )}
          </div>
          {errors.files ? (
            <p className="cd-error" role="alert">
              {errors.files}
            </p>
          ) : (
            <p className="cd-help">Ảnh JPEG/PNG/WebP tối đa 10 MB, video MP4/WebM tối đa 30 MB.</p>
          )}
        </div>

        {failure && (
          <p className="cd-alert" role="alert">
            {failure}
          </p>
        )}
        <div className="cd-footer">
          <button type="button" className="cd-btn" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button className="cd-btn primary" disabled={busy}>
            {busy ? "Đang gửi…" : "Gửi đánh giá"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
