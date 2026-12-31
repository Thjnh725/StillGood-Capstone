"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Modal } from "../../components/ui/modal";
import { list, num, raw, request, send, str, type Raw } from "../../lib/api";
import {
  bandLabels,
  claimTag,
  exceptionReasons,
  uploadEvidence,
} from "./feedback-api";
import { validateEvidence } from "./evidence-validation";
import { useServerClock } from "./use-server-clock";

// The six kinds of problem, in plain words.
const TYPES = [
  { id: "DAMAGED", title: "Sản phẩm hư hỏng", hint: "Bị hỏng, vỡ, móp méo, dập nát" },
  { id: "EXPIRY_MISMATCH", title: "Hạn sử dụng không đúng", hint: "Hạn dùng khác với mô tả hoặc đã hết hạn" },
  { id: "WRONG_ITEM", title: "Giao sai sản phẩm", hint: "Nhận sản phẩm khác với đơn đã đặt" },
  { id: "MISSING_ITEM", title: "Thiếu sản phẩm", hint: "Thiếu số lượng hoặc thiếu món" },
  { id: "DELIVERY", title: "Vấn đề khi giao hàng", hint: "Giao trễ, thái độ giao hàng, thất lạc" },
  { id: "OTHER", title: "Vấn đề khác", hint: "Không thuộc các nhóm trên" },
];
// What the buyer asks for. Which of these is allowed depends on the shelf life at receipt; the server checks it again.
const REMEDIES = [
  { id: "REPLACE", title: "Đổi trả", hint: "Cửa hàng giao lại một sản phẩm khác cho bạn." },
  { id: "FULL_REFUND", title: "Hoàn tiền", hint: "Hoàn lại đủ giá trị sản phẩm này vào Ví StillGood của bạn." },
];
type Errors = Record<string, string>;
const MAX_FILES = 5;

export function ComplaintForm({
  orderId,
  defaultItemId,
  initialMode = "request",
  onClose,
  onSent,
}: {
  orderId: number;
  defaultItemId: number;
  // "exception" opens the report of a special problem (for after the window, or for a problem the countdown does not cover).
  initialMode?: "request" | "exception";
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const [items, setItems] = useState<Raw[] | null>(null);
  const [claims, setClaims] = useState<Raw>({});
  const [serverNow, setServerNow] = useState<unknown>(null);
  const [itemId, setItemId] = useState(0);
  const [mode, setMode] = useState<"request" | "exception">(initialMode);
  const [type, setType] = useState("");
  const [remedy, setRemedy] = useState("");
  const [reason, setReason] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const now = useServerClock(serverNow);

  // Each product of the order is its own request, so the buyer picks which one. What each product allows comes from the server.
  useEffect(() => {
    let active = true;
    request(`/api/orders/${orderId}`)
      .then((result) => {
        if (!active) return;
        const detail = raw(result);
        const rows = list(detail.items ?? detail.details);
        const byLine = raw(detail.claims);
        setItems(rows);
        setClaims(byLine);
        setServerNow(detail.serverNow);
        const usable = rows.filter((r) => {
          const c = raw(byLine[String(num(r.maChiTietDonHang))]);
          return c.canFile === true || c.exceptionAllowed === true;
        });
        const preferred = usable.find((r) => num(r.maChiTietDonHang) === defaultItemId);
        const pick = preferred ?? usable[0];
        if (pick) setItemId(num(pick.maChiTietDonHang));
      })
      .catch(() => {
        if (!active) return;
        setItems([]);
        setItemId(defaultItemId);
      });
    return () => {
      active = false;
    };
  }, [orderId, defaultItemId]);

  const claim = raw(claims[String(itemId)]);
  const canRequest = claim.canFile === true;
  const canReport = claim.exceptionAllowed === true;
  // After the window only the special-problem report is left.
  const reporting = mode === "exception" || (!canRequest && canReport);
  const remedies = useMemo(() => {
    const allowed = list(claim.remedies).length ? (claim.remedies as unknown[]).map(String) : ["REPLACE", "FULL_REFUND"];
    return reporting ? REMEDIES : REMEDIES.filter((r) => allowed.includes(r.id));
  }, [claim, reporting]);
  // Short-dated goods can only be refunded: choose it for the buyer.
  useEffect(() => {
    if (!reporting && remedies.length === 1) setRemedy(remedies[0].id);
    else if (remedy && !remedies.some((r) => r.id === remedy)) setRemedy("");
  }, [remedies, reporting, remedy]);
  const tag = claimTag(claim, now);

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

  const clear = (key: string) =>
    setErrors((old) => {
      if (!old[key]) return old;
      const copy = { ...old };
      delete copy[key];
      return copy;
    });

  function pick(picked: FileList | null) {
    if (!picked) return;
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const found: Errors = {};
    if (!itemId) found.item = "Vui lòng chọn sản phẩm bạn muốn gửi yêu cầu.";
    if (!type) found.type = "Vui lòng chọn vấn đề bạn gặp phải.";
    if (reporting && !reason) found.reason = "Vui lòng chọn loại vấn đề đặc biệt.";
    if (!reporting && !remedy) found.remedy = "Vui lòng chọn bạn muốn đổi trả hay hoàn tiền.";
    if (!title.trim()) found.title = "Vui lòng nhập tiêu đề ngắn gọn.";
    if (!content.trim()) found.content = "Vui lòng mô tả vấn đề bạn gặp phải.";
    else if (content.trim().length < 10)
      found.content = "Vui lòng mô tả chi tiết hơn (ít nhất 10 ký tự).";
    if (files.length === 0)
      found.files = "Vui lòng đính kèm ít nhất 1 ảnh hoặc video thực tế.";
    setFailure("");
    if (Object.keys(found).length) {
      setErrors(found);
      window.setTimeout(() => {
        const first = formElement.querySelector<HTMLElement>(".invalid");
        first?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 30);
      return;
    }
    setBusy(true);
    try {
      const upload = new FormData();
      files.forEach((file) => upload.append("images", file));
      const hinhAnh = await uploadEvidence(upload);
      await send("/api/complaints", "POST", {
        maChiTietDonHang: itemId,
        loaiKhieuNai: type,
        phuongAnMongMuon: remedy || undefined,
        lyDoNgoaiLe: reporting ? reason : undefined,
        tieuDe: title.trim(),
        noiDung: content.trim(),
        hinhAnh,
      });
      onSent(
        reporting
          ? "Đã gửi báo cáo. Quản trị viên sẽ xem xét; báo cáo không tự động được hoàn tiền hay đổi trả. Theo dõi tại mục Hỗ trợ."
          : "Đã gửi yêu cầu. Người bán có 24 giờ để phản hồi; nếu không đồng ý hoặc không phản hồi, yêu cầu sẽ chuyển cho quản trị viên xử lý như một khiếu nại. Theo dõi tại mục Hỗ trợ.",
      );
      onClose();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Không gửi được yêu cầu. Vui lòng thử lại.");
      setBusy(false);
    }
  }

  const noneUsable =
    items != null &&
    items.length > 0 &&
    items.every((r) => {
      const c = raw(claims[String(num(r.maChiTietDonHang))]);
      return c.canFile !== true && c.exceptionAllowed !== true;
    });

  return (
    <Modal
      title={reporting ? "Báo cáo vấn đề đặc biệt" : "Yêu cầu đổi trả/hoàn tiền"}
      onClose={() => !busy && onClose()}
      wide
    >
      <form noValidate onSubmit={submit} className="cd cd-page">
        <p className="cd-help">
          {reporting
            ? "Dùng khi đã hết thời hạn gửi yêu cầu thông thường hoặc khi gặp vấn đề đặc biệt (lỗi ẩn, hạn sử dụng thực tế sai, mất an toàn thực phẩm…). Quản trị viên sẽ xem xét từng trường hợp; báo cáo không tự động được hoàn tiền hay đổi trả."
            : "Hãy cho chúng tôi biết sản phẩm gặp vấn đề gì và bạn muốn được xử lý thế nào. Yêu cầu được gửi tới người bán trước; nếu người bán không đồng ý hoặc không phản hồi trong 24 giờ, quản trị viên sẽ xem xét như một khiếu nại. Mỗi sản phẩm chỉ có một yêu cầu tại một thời điểm."}
        </p>

        <section className="cd-section">
          <h3>
            <span className="cd-num">1</span> Sản phẩm bạn muốn gửi yêu cầu
          </h3>
          {items == null ? (
            <p className="cd-help">Đang tải sản phẩm trong đơn…</p>
          ) : items.length === 0 ? (
            <p className="cd-help">Không tải được sản phẩm của đơn hàng. Vui lòng thử lại.</p>
          ) : (
            <div className={"cd-items" + (errors.item ? " invalid" : "")} role="radiogroup" aria-label="Sản phẩm">
              {items.map((row) => {
                const id = num(row.maChiTietDonHang);
                const c = raw(claims[String(id)]);
                const usable = c.canFile === true || c.exceptionAllowed === true;
                const note = c.canFile === true ? claimTag(c, now) : str(c.reason);
                return (
                  <label className={"cd-choice cd-item" + (usable ? "" : " disabled")} key={id}>
                    <input
                      type="radio"
                      name="item"
                      value={id}
                      disabled={!usable}
                      checked={itemId === id}
                      onChange={() => {
                        setItemId(id);
                        clear("item");
                      }}
                    />
                    <span className="cd-choice-body">
                      <b>{str(row.tenSanPhamSnapshot)}</b>
                      <span>
                        Số lượng {num(row.soLuong)}
                        {str(c.band) ? ` · ${bandLabels[str(c.band)] ?? ""}` : ""}
                        {note ? ` · ${note}` : ""}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          {noneUsable && (
            <p className="cd-error" role="alert">
              Không còn sản phẩm nào trong đơn này có thể gửi yêu cầu.
            </p>
          )}
          {errors.item && (
            <p className="cd-error" role="alert">
              {errors.item}
            </p>
          )}
          {!!itemId && !reporting && tag && (
            <p className="cd-help">
              <b>{tag}.</b> Hạn gửi tính từ lúc bạn nhận hàng.
            </p>
          )}
          {!!itemId && !reporting && str(claim.band) === "UNDER_7" && (
            <p className="cd-help">
              Sản phẩm này khi nhận còn hạn dưới 7 ngày nên chỉ có thể yêu cầu hoàn tiền.
            </p>
          )}
          {!!itemId && !canRequest && canReport && (
            <p className="cd-help">
              Đã hết thời hạn gửi yêu cầu thông thường. Bạn vẫn có thể báo cáo vấn đề đặc biệt bên dưới.
            </p>
          )}
          {!!itemId && canRequest && canReport && (
            <p className="cd-help">
              {reporting ? (
                <button type="button" className="text-button" onClick={() => setMode("request")}>
                  ← Quay lại gửi yêu cầu thông thường
                </button>
              ) : (
                <button type="button" className="text-button" onClick={() => setMode("exception")}>
                  Gặp vấn đề đặc biệt (lỗi ẩn, mất an toàn thực phẩm…)? Báo cáo cho quản trị viên
                </button>
              )}
            </p>
          )}
        </section>

        <section className="cd-section">
          <h3>
            <span className="cd-num">2</span> Bạn gặp vấn đề gì?
          </h3>
          <div
            className={"cd-choices" + (errors.type ? " invalid" : "")}
            role="radiogroup"
            aria-label="Vấn đề gặp phải"
          >
            {TYPES.map((t) => (
              <label className="cd-choice" key={t.id}>
                <input
                  type="radio"
                  name="type"
                  value={t.id}
                  checked={type === t.id}
                  onChange={() => {
                    setType(t.id);
                    clear("type");
                  }}
                />
                <span className="cd-choice-body">
                  <b>{t.title}</b>
                  <span>{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.type && (
            <p className="cd-error" role="alert">
              {errors.type}
            </p>
          )}
        </section>

        {reporting && (
          <section className="cd-section">
            <h3>
              <span className="cd-num">3</span> Đó là vấn đề đặc biệt nào?
            </h3>
            <div
              className={"cd-choices" + (errors.reason ? " invalid" : "")}
              role="radiogroup"
              aria-label="Loại vấn đề đặc biệt"
            >
              {Object.entries(exceptionReasons).map(([id, r]) => (
                <label className="cd-choice" key={id}>
                  <input
                    type="radio"
                    name="reason"
                    value={id}
                    checked={reason === id}
                    onChange={() => {
                      setReason(id);
                      clear("reason");
                    }}
                  />
                  <span className="cd-choice-body">
                    <b>{r.title}</b>
                    <span>{r.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {errors.reason && (
              <p className="cd-error" role="alert">
                {errors.reason}
              </p>
            )}
          </section>
        )}

        <section className="cd-section">
          <h3>
            <span className="cd-num">{reporting ? 4 : 3}</span> Bạn muốn được xử lý thế nào?
            {reporting && <small> (không bắt buộc)</small>}
          </h3>
          <div
            className={"cd-choices" + (errors.remedy ? " invalid" : "")}
            role="radiogroup"
            aria-label="Cách xử lý mong muốn"
          >
            {remedies.map((r) => (
              <label className="cd-choice" key={r.id}>
                <input
                  type="radio"
                  name="remedy"
                  value={r.id}
                  checked={remedy === r.id}
                  onChange={() => {
                    setRemedy(r.id);
                    clear("remedy");
                  }}
                />
                <span className="cd-choice-body">
                  <b>{r.title}</b>
                  <span>{r.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.remedy && (
            <p className="cd-error" role="alert">
              {errors.remedy}
            </p>
          )}
        </section>

        <section className="cd-section">
          <h3>
            <span className="cd-num">{reporting ? 5 : 4}</span> Mô tả vấn đề
          </h3>
          <div className={"cd-field" + (errors.title ? " invalid" : "")}>
            <label className="cd-label" htmlFor="cf-title">
              Tiêu đề <small>(bắt buộc)</small>
            </label>
            <input
              id="cf-title"
              type="text"
              maxLength={150}
              placeholder="Ví dụ: Hộp sữa bị móp, rò rỉ"
              value={title}
              aria-invalid={!!errors.title}
              onChange={(e) => {
                setTitle(e.target.value);
                clear("title");
              }}
            />
            {errors.title && (
              <p className="cd-error" role="alert">
                {errors.title}
              </p>
            )}
          </div>
          <div className={"cd-field" + (errors.content ? " invalid" : "")}>
            <label className="cd-label" htmlFor="cf-content">
              Chi tiết <small>(bắt buộc)</small>
            </label>
            <textarea
              id="cf-content"
              maxLength={2000}
              placeholder="Mô tả rõ bạn thấy gì khi nhận hàng, vấn đề xảy ra từ khi nào…"
              value={content}
              aria-invalid={!!errors.content}
              onChange={(e) => {
                setContent(e.target.value);
                clear("content");
              }}
            />
            {errors.content && (
              <p className="cd-error" role="alert">
                {errors.content}
              </p>
            )}
          </div>
        </section>

        <section className="cd-section">
          <h3>
            <span className="cd-num">{reporting ? 6 : 5}</span> Ảnh hoặc video thực tế <small>(bắt buộc)</small>
          </h3>
          <div className={"cd-field" + (errors.files ? " invalid" : "")}>
            <label className="cd-pick">
              <input
                type="file"
                multiple
                hidden
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                onChange={(e) => {
                  pick(e.target.files);
                  e.target.value = "";
                }}
              />
              + Chọn ảnh / video
            </label>
            <p className="cd-help">
              Chụp rõ sản phẩm và vấn đề bạn gặp. Tối đa {MAX_FILES} tệp. Ảnh JPEG/PNG/WebP
              tối đa 10 MB, video MP4/WebM tối đa 30 MB.
            </p>
            {errors.files && (
              <p className="cd-error" role="alert">
                {errors.files}
              </p>
            )}
            {previews.length > 0 && (
              <div className="cd-files">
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
                      onClick={() => setFiles(files.filter((_, n) => n !== i))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {failure && (
          <p className="cd-alert" role="alert">
            {failure}
          </p>
        )}
        <div className="cd-footer">
          <button type="button" className="cd-btn" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button className="cd-btn primary" disabled={busy || noneUsable || !itemId}>
            {busy ? "Đang gửi…" : reporting ? "Gửi báo cáo" : "Gửi yêu cầu"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
