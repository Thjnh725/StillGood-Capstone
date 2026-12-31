"use client";
import { PrivateMedia } from "../../../../../packages/shared/private-media";

import { useState, type FormEvent } from "react";
import { label, list, num, raw, send, str, type Raw } from "../../lib/api";
import {
  actorName,
  complaintNext,
  complaintTypes,
  escalationReasons,
  formatDateTime,
  isTierOne,
  isVideoUrl,
  kindLabel,
  parseUtc,
  replacementSettled,
  resolutions,
  stagesFor,
  stepLabel,
  uploadEvidence,
} from "./feedback-api";
import { RefundProgress } from "./refund-bank-info";

type Tone = "info" | "warn" | "ok" | "bad";
type Errors = Record<string, string>;

// How the seller answers: agree (and say how to settle it) or disagree (and prove it).
const STANCES = [
  {
    id: "AGREE",
    title: "Tôi đồng ý với khiếu nại",
    hint: "Cửa hàng nhận lỗi và đề nghị cách xử lý. Người mua được giải quyết nhanh hơn.",
  },
  {
    id: "DISAGREE",
    title: "Tôi không đồng ý",
    hint: "Hàng đúng như mô tả. Cần nêu lý do và đính kèm ảnh/video chứng minh.",
  },
];
// On a tier-1 request the seller accepts exactly what the buyer asked for, so there is nothing to propose.
const TIER_ONE_STANCES = (remedy: string) => [
  {
    id: "AGREE",
    title: `Tôi đồng ý ${remedy ? resolutions[remedy].toLowerCase() : "theo yêu cầu"}`,
    hint: "Hai bên tự giải quyết, không cần quản trị viên, không mất phí xử lý và không bị tính điểm vi phạm.",
  },
  {
    id: "DISAGREE",
    title: "Tôi không đồng ý",
    hint: "Cần nêu lý do và đính kèm ảnh/video. Yêu cầu sẽ chuyển cho quản trị viên xử lý như một khiếu nại.",
  },
];
const PROPOSALS = [
  { id: "REPLACE", title: "Đổi trả", hint: "Giao lại sản phẩm khác cho người mua." },
  { id: "FULL_REFUND", title: "Hoàn tiền", hint: "Hoàn đủ giá trị sản phẩm." },
];

const statusTone = (status: string): string =>
  ["RESOLVED", "ACCEPTED"].includes(status)
    ? "ok"
    : ["REJECTED", "APPEALED"].includes(status)
      ? "bad"
      : ["NEEDS_EVIDENCE", "AWAITING_SELLER"].includes(status)
        ? "warn"
        : "";

// Photo/video picker. `required` only changes the wording; the check itself happens on submit so the
// message can be shown next to the field in plain Vietnamese.
function MediaField({
  required,
  error,
  onPick,
}: {
  required?: boolean;
  error?: string;
  onPick?: () => void;
}) {
  return (
    <div className={"cd-field" + (error ? " invalid" : "")}>
      <label className="cd-label" htmlFor="cd-media">
        Ảnh / video thực tế{" "}
        <small>({required ? "bắt buộc, ít nhất 1 tệp" : "không bắt buộc"})</small>
      </label>
      <input
        id="cd-media"
        type="file"
        name="images"
        multiple
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
        aria-invalid={!!error}
        onChange={onPick}
      />
      <p className="cd-help">
        Tối đa 5 tệp mỗi lần. Ảnh JPEG/PNG/WebP tối đa 10 MB, video MP4/WebM tối
        đa 30 MB.
      </p>
      {error && (
        <p className="cd-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function TextField({
  name,
  title,
  help,
  error,
  required = true,
  onInput,
}: {
  name: string;
  title: string;
  help?: string;
  error?: string;
  required?: boolean;
  onInput?: () => void;
}) {
  return (
    <div className={"cd-field" + (error ? " invalid" : "")}>
      <label className="cd-label" htmlFor={`cd-${name}`}>
        {title} <small>({required ? "bắt buộc" : "không bắt buộc"})</small>
      </label>
      <textarea
        id={`cd-${name}`}
        name={name}
        maxLength={900}
        aria-invalid={!!error}
        onInput={onInput}
      />
      {help && !error && <p className="cd-help">{help}</p>}
      {error && (
        <p className="cd-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const unavailableReason: Record<string, string> = {
  OUT_OF_STOCK: "đã hết hàng",
  NO_SUITABLE_LOT: "không còn lô phù hợp (hạn sử dụng)",
  OTHER: "không thể cung cấp hàng thay thế",
};
const goodsLabel: Record<string, string> = {
  AWAITING_INSPECTION: "Đang chờ kiểm tra, chưa tính vào tồn kho.",
  RESELLABLE: "Đã kiểm tra: còn nguyên vẹn, bán lại được.",
  NOT_RESELLABLE: "Đã kiểm tra: không đủ điều kiện bán lại, không cộng vào tồn kho.",
};

export function ComplaintDetail({
  detail,
  role,
  refresh,
}: {
  detail: Raw;
  role: string;
  refresh: () => Promise<void>;
}) {
  const c = raw(detail.complaint),
    item = raw(detail.item);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [next, setNext] = useState("");
  const [stance, setStance] = useState("");
  const [proposal, setProposal] = useState("");
  const [appealing, setAppealing] = useState(false);
  const [panel, setPanel] = useState<"" | "notReceived" | "review" | "withdraw" | "shortage" | "declineRefund">("");
  const [errors, setErrors] = useState<Errors>({});
  const id = num(c.maKhieuNai);
  const status = str(c.trangThai);
  const plan = str(c.phuongAnXuLy);
  const tierOne = isTierOne(c);
  const wanted = str(c.phuongAnMongMuon);
  const staff = ["Staff", "Admin"].includes(role);
  // Fixed at mount: deadlines are only shown and used to hide steps; the API enforces them.
  const [now] = useState(Date.now);
  const time = (value: unknown) => parseUtc(value)?.getTime() ?? null;
  const sellerDeadline = time(c.hanPhanHoiNguoiBan);
  const appealDeadline = time(c.hanKhangNghi);
  const evidenceDeadline = time(c.hanBoSungBangChung);
  const appealed = c.daKhangNghi === true;
  const sellerAccepted = !!c.nguoiBanChapNhanLuc;
  // The seller can still appeal an acceptance until the deadline, unless they accepted it or already appealed once.
  const appealOpen =
    status === "ACCEPTED" &&
    !appealed &&
    !sellerAccepted &&
    appealDeadline != null &&
    now < appealDeadline;
  const sellerTimeLeft =
    status === "AWAITING_SELLER" && sellerDeadline != null && now < sellerDeadline;
  const sellerCanRespond =
    role === "Seller" &&
    status === "AWAITING_SELLER" &&
    (sellerDeadline == null || now <= sellerDeadline);
  const sellerCanAppeal = role === "Seller" && appealOpen;
  const buyerCanAddEvidence = role === "Buyer" && status === "NEEDS_EVIDENCE";
  const replaced = plan === "REPLACE";
  const delivered = !!c.doiHangGiaoLuc;
  const received = !!c.doiHangNhanLuc;
  const settled = replacementSettled(c);
  const reportedMissing = !!c.doiHangChuaNhanLuc;
  const buyerCanConfirm =
    role === "Buyer" && status === "RESOLVING" && replaced && delivered && !settled;
  const buyerCanReportMissing = buyerCanConfirm && !reportedMissing;
  // The seller records the hand-over of a replacement they agreed to (tier 1); an admin does it once it is a complaint.
  const sellerCanShip =
    role === "Seller" && tierOne && status === "RESOLVING" && replaced && !delivered;
  const unavailable = !!c.doiHangKhongCoLuc;
  const sellerCanReportShortage = sellerCanShip && !unavailable;
  // The seller has no replacement to give: the buyer picks a refund into the wallet, or asks an admin.
  const buyerMustChoose =
    role === "Buyer" && tierOne && status === "RESOLVING" && replaced && !delivered && unavailable;
  // Goods that came back are put on sale again only after the store or staff inspected them.
  const goodsToInspect = plan === "REPLACE" && str(c.hangTraTrangThai) === "AWAITING_INSPECTION" && (role === "Seller" || staff);
  // The buyer may take a request back until a decision or something irreversible (the API enforces the same rules).
  const buyerCanWithdraw =
    role === "Buyer" &&
    (["SUBMITTED", "AWAITING_SELLER", "IN_REVIEW", "NEEDS_EVIDENCE"].includes(status) ||
      (tierOne && status === "RESOLVING" && !delivered));
  const reviewBy = time(c.hanXemXetLaiNguoiMua);
  const buyerCanReview =
    role === "Buyer" &&
    status === "REJECTED" &&
    c.nguoiMuaKhangNghi !== true &&
    reviewBy != null &&
    now <= reviewBy;
  // Steps staff may pick now. The API enforces the same rules; hiding them here avoids offering a step that will be refused.
  // The seller is asked once: after that the step is no longer offered. Accepting needs the seller to have been asked.
  const askedSeller = list(detail.history).some(
    (h) => str(h.trangThaiMoi) === "AWAITING_SELLER",
  );
  // A replacement is finished only when the buyer confirms receipt or an admin verifies it; time passing never counts.
  const replacementWaiting = status === "RESOLVING" && replaced && !settled;
  const options = (complaintNext[status] ?? []).filter(
    (value) =>
      !(value === "RESOLVING" && appealOpen) &&
      !(status === "AWAITING_SELLER" && tierOne) &&
      !(status === "AWAITING_SELLER" && value === "IN_REVIEW" && sellerTimeLeft) &&
      !(value === "RESOLVED" && replaced && replacementWaiting) &&
      !(value === "AWAITING_SELLER" && askedSeller) &&
      !(value === "ACCEPTED" && status === "IN_REVIEW" && !askedSeller) &&
      // Both sides already agree, so there is nothing to ask the buyer.
      !(value === "NEEDS_EVIDENCE" && status === "IN_REVIEW" && str(c.nguoiBanQuanDiem) === "AGREE"),
  );
  const images = list(detail.images);
  const buyerImages = images.filter((i) => str(i.nguoiTaiLen) !== "SELLER");
  const sellerImages = images.filter((i) => str(i.nguoiTaiLen) === "SELLER");
  const history = list(detail.history);
  const sellerNotes = history.filter(
    (h) => str(h.nguoiThucHienLoai) === "SELLER" && str(h.ghiChu),
  );
  const stages = stagesFor(c);

  // What this person should do (or know) right now.
  function guidance(): { tone: Tone; title: string; body: string } {
    const by = (value: unknown) => formatDateTime(value);
    if (role === "Seller") {
      if (sellerCanRespond && tierOne)
        return {
          tone: "warn",
          title: `Người mua yêu cầu ${resolutions[wanted]?.toLowerCase() ?? "đổi/hoàn"}. Hãy phản hồi`,
          body: `Đồng ý thì hai bên tự giải quyết (không phí, không điểm vi phạm). Không đồng ý thì nêu lý do kèm ảnh/video; yêu cầu sẽ chuyển cho quản trị viên${
            c.hanPhanHoiNguoiBan ? `. Hạn phản hồi: ${by(c.hanPhanHoiNguoiBan)}` : ""
          }. Quá hạn không phản hồi, yêu cầu cũng chuyển cho quản trị viên.`,
        };
      if (sellerCanRespond)
        return {
          tone: "warn",
          title: "Khách hàng khiếu nại sản phẩm của bạn. Hãy phản hồi",
          body: `Chọn quan điểm của bạn và giải thích ngắn gọn, đính kèm ảnh/video nếu có${
            c.hanPhanHoiNguoiBan ? `. Hạn phản hồi: ${by(c.hanPhanHoiNguoiBan)}` : ""
          }. Không phản hồi đúng hạn thì quản trị viên sẽ quyết định theo thông tin của người mua.`,
        };
      if (status === "AWAITING_SELLER")
        return {
          tone: "bad",
          title: "Đã quá hạn phản hồi",
          body: "Yêu cầu sẽ chuyển cho quản trị viên quyết định dựa trên thông tin của người mua.",
        };
      if (sellerCanShip && unavailable)
        return {
          tone: "warn",
          title: "Bạn đã báo chưa thể đổi hàng",
          body: "Đang chờ người mua chọn hoàn tiền vào Ví StillGood hoặc nhờ quản trị viên xem xét. Nếu tìm được hàng thay thế, bạn vẫn có thể ghi nhận giao hàng đổi bên dưới.",
        };
      if (sellerCanShip)
        return {
          tone: "warn",
          title: "Bạn đã đồng ý đổi hàng. Hãy giao sản phẩm thay thế",
          body: `Ghi lại việc giao hàng đổi bên dưới${
            c.hanGiaoHangDoi ? ` trước ${by(c.hanGiaoHangDoi)}` : ""
          }. Quá hạn mà chưa giao, yêu cầu sẽ chuyển thành khiếu nại cho quản trị viên.`,
        };
      if (status === "RESOLVING" && replaced && delivered && reportedMissing && !settled)
        return {
          tone: "warn",
          title: "Người mua báo chưa nhận được hàng đổi",
          body: "Quản trị viên sẽ xác minh việc giao hàng. Bạn có thể được yêu cầu giao lại hoặc hoàn tiền.",
        };
      if (sellerCanAppeal)
        return {
          tone: "info",
          title: "Khiếu nại đã được chấp nhận",
          body: `Bạn có thể đồng ý kết quả để việc xử lý cho người mua bắt đầu ngay, hoặc kháng nghị một lần trước ${by(c.hanKhangNghi)}.`,
        };
    }
    if (buyerMustChoose)
      return {
        tone: "warn",
        title: "Cửa hàng chưa thể đổi hàng cho bạn",
        body: `Cửa hàng ${unavailableReason[str(c.doiHangKhongCoLyDo)] ?? "không có hàng thay thế"}${
          str(c.doiHangKhongCoGhiChu) ? `: ${str(c.doiHangKhongCoGhiChu)}` : ""
        }. Bạn có thể chuyển sang hoàn tiền vào Ví StillGood, hoặc nhờ quản trị viên xem xét. Hồ sơ không được tính là đã đổi hàng.`,
      };
    if (buyerCanConfirm)
      return reportedMissing
        ? {
            tone: "warn",
            title: "Quản trị viên đang xác minh việc giao hàng đổi",
            body: "Bạn đã báo chưa nhận được hàng. Nếu hàng đến sau đó, bạn vẫn có thể xác nhận đã nhận.",
          }
        : {
            tone: "info",
            title: "Cửa hàng báo đã giao hàng đổi cho bạn",
            body: `Chỉ xác nhận khi bạn thực sự đã nhận được hàng. Nếu chưa nhận được, hãy báo để quản trị viên xác minh${
              c.doiHangQuaHanLuc ? " (đã quá 5 ngày, hệ thống không tự coi là đã nhận)" : ""
            }.`,
          };
    if (tierOne && role === "Buyer" && status === "AWAITING_SELLER")
      return {
        tone: "info",
        title: "Đang chờ người bán phản hồi",
        body: `Người bán có đến ${by(c.hanPhanHoiNguoiBan)} để đồng ý hoặc phản đối. Nếu không đồng ý hoặc không phản hồi, yêu cầu chuyển cho quản trị viên xử lý như một khiếu nại.`,
      };
    if (tierOne && role === "Buyer" && status === "RESOLVING" && !replaced)
      return {
        tone: "ok",
        title: "Người bán đã đồng ý hoàn tiền",
        body: "Theo dõi tiến trình hoàn tiền bên dưới. Tiền hoàn sẽ được cộng vào Ví StillGood của bạn.",
      };
    if (tierOne && role === "Buyer" && status === "RESOLVING" && replaced && !delivered)
      return {
        tone: "ok",
        title: "Người bán đã đồng ý đổi hàng",
        body: `Cửa hàng sẽ giao hàng đổi${c.hanGiaoHangDoi ? ` trước ${by(c.hanGiaoHangDoi)}` : ""}. Quá hạn, yêu cầu sẽ chuyển cho quản trị viên.`,
      };
    if (buyerCanReview)
      return {
        tone: "bad",
        title: "Khiếu nại bị từ chối",
        body: `Nếu không đồng ý, bạn có thể yêu cầu xem xét lại một lần (một quản trị viên khác sẽ xem lại) trước ${by(c.hanXemXetLaiNguoiMua)}. Lý do: ${str(c.lyDoTuChoi)}`,
      };
    if (buyerCanAddEvidence)
      return {
        tone: "warn",
        title: "Quản trị viên cần bạn bổ sung bằng chứng",
        body: `Gửi thêm ảnh/video thực tế kèm giải thích${
          c.hanBoSungBangChung
            ? ` trước ${by(c.hanBoSungBangChung)}${evidenceDeadline != null && now > evidenceDeadline ? " (đã quá hạn)" : ""}`
            : ""
        }. Quá hạn khiếu nại sẽ tự đóng.`,
      };
    const escalated = str(c.lenTangLyDo);
    const generic: Record<string, { tone: Tone; title: string; body: string }> = {
      SUBMITTED: { tone: "info", title: "Khiếu nại đã gửi", body: "Đang chờ quản trị viên tiếp nhận." },
      AWAITING_SELLER: { tone: "info", title: "Đang chờ người bán phản hồi", body: c.hanPhanHoiNguoiBan ? `Hạn phản hồi: ${by(c.hanPhanHoiNguoiBan)}.` : "" },
      NEEDS_EVIDENCE: { tone: "info", title: "Đang chờ người mua bổ sung bằng chứng", body: c.hanBoSungBangChung ? `Hạn bổ sung: ${by(c.hanBoSungBangChung)}.` : "" },
      IN_REVIEW: {
        tone: "info",
        title: "Quản trị viên đang xem xét",
        body: escalated
          ? `Yêu cầu đã chuyển thành khiếu nại (${(escalationReasons[escalated] ?? "").toLowerCase()}). Chưa cần bạn làm gì thêm.`
          : "Chưa cần bạn làm gì thêm.",
      },
      ACCEPTED: { tone: "ok", title: "Khiếu nại đã được chấp nhận", body: appealOpen && c.hanKhangNghi ? `Người bán có thể kháng nghị đến ${by(c.hanKhangNghi)}.` : "Việc đổi hàng hoặc hoàn tiền sắp được thực hiện." },
      APPEALED: {
        tone: "warn",
        title: str(c.khangNghiBoi) === "BUYER" ? "Đang xem xét lại khiếu nại bị từ chối" : "Người bán kháng nghị",
        body: "Quản trị viên đang xem xét lại kết quả.",
      },
      RESOLVING: { tone: "info", title: "Đang giải quyết", body: replaced ? "Cửa hàng đang đổi hàng cho người mua." : "Đang hoàn tiền cho người mua." },
      RESOLVED: { tone: "ok", title: "Đã giải quyết", body: `${kindLabel(c)} đã được xử lý xong.` },
      REJECTED: { tone: "bad", title: "Khiếu nại bị từ chối", body: str(c.lyDoTuChoi) },
      CLOSED: {
        tone: "ok",
        title: `${kindLabel(c)} đã đóng`,
        body: str(c.lyDoDong) === "WITHDRAWN" ? "Người mua đã rút yêu cầu." : "Không còn bước nào cần làm.",
      },
    };
    return generic[status] ?? { tone: "info", title: label[status] || status, body: "" };
  }
  const guide = guidance();

  // Shows the messages next to the fields and brings the first problem into view.
  function invalid(form: HTMLFormElement, found: Errors) {
    setErrors(found);
    setError("");
    setMessage("");
    window.setTimeout(() => {
      const first = form.querySelector<HTMLElement>(".invalid");
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      first?.querySelector<HTMLElement>("textarea,input,select")?.focus({ preventScroll: true });
    }, 30);
  }
  const clear = (key: string) =>
    setErrors((old) => {
      if (!old[key]) return old;
      const copy = { ...old };
      delete copy[key];
      return copy;
    });

  async function run(
    task: () => Promise<unknown>,
    done: string,
    element?: HTMLFormElement,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    setErrors({});
    try {
      await task();
      element?.reset();
      setNext("");
      setStance("");
      setProposal("");
      setAppealing(false);
      setPanel("");
      setMessage(done);
      try {
        await refresh();
      } catch {
        setMessage("Đã lưu. Hãy tải lại để xem trạng thái mới.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thực hiện được thao tác.");
    } finally {
      setBusy(false);
    }
  }
  const post = (action: string, body: unknown = {}) =>
    send(`/api/complaints/${id}/${action}`, "POST", body);
  const files = (form: FormData) =>
    form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  const text = (form: FormData, name: string) => str(form.get(name)).trim();

  function submitResponse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const found: Errors = {};
    const note = text(form, "content");
    if (!stance) found.stance = "Vui lòng chọn quan điểm của bạn về yêu cầu này.";
    if (stance === "AGREE" && !tierOne && !proposal)
      found.proposal = "Vui lòng chọn cách xử lý mà bạn đề nghị.";
    if (stance === "DISAGREE") {
      if (!note) found.content = "Vui lòng nhập lý do bạn không đồng ý để quản trị viên có căn cứ xem xét.";
      else if (note.length < 10) found.content = "Vui lòng nêu rõ lý do hơn (ít nhất 10 ký tự).";
      if (files(form).length === 0)
        found.images = "Vui lòng đính kèm ít nhất 1 ảnh hoặc video để chứng minh.";
    }
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      async () =>
        post("seller-response", {
          quanDiem: stance,
          phuongAnDeNghi: stance === "AGREE" && !tierOne ? proposal : null,
          noiDung: note || null,
          hinhAnh: await uploadEvidence(form),
        }),
      !tierOne
        ? "Đã gửi phản hồi. Quản trị viên sẽ xem xét."
        : stance === "AGREE"
          ? "Đã đồng ý. Hai bên tự thực hiện, không cần quản trị viên quyết định."
          : "Đã gửi phản hồi. Yêu cầu chuyển cho quản trị viên xử lý như một khiếu nại.",
      element,
    );
  }
  function submitNotReceived(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const note = text(form, "content");
    if (!note) return invalid(element, { content: "Vui lòng mô tả tình trạng bạn gặp." });
    if (note.length < 10)
      return invalid(element, { content: "Vui lòng mô tả rõ hơn (ít nhất 10 ký tự)." });
    void run(
      async () =>
        post("replacement/not-received", { noiDung: note, hinhAnh: await uploadEvidence(form) }),
      "Đã báo chưa nhận được hàng. Quản trị viên sẽ xác minh.",
      element,
    );
  }
  function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const note = text(form, "content");
    if (!note) return invalid(element, { content: "Vui lòng nhập lý do bạn không đồng ý." });
    if (note.length < 10)
      return invalid(element, { content: "Vui lòng nêu rõ lý do (ít nhất 10 ký tự)." });
    void run(
      async () =>
        post("review-request", { noiDung: note, hinhAnh: await uploadEvidence(form) }),
      "Đã gửi đề nghị xem xét lại. Một quản trị viên khác sẽ xem lại.",
      element,
    );
  }
  function submitWithdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => post("withdraw", { lyDo: text(form, "content") || null }), "Đã rút yêu cầu.");
  }
  function submitAppeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const note = text(form, "content");
    if (!note) return invalid(element, { content: "Vui lòng nhập lý do kháng nghị." });
    if (note.length < 10)
      return invalid(element, { content: "Vui lòng nêu rõ lý do (ít nhất 10 ký tự)." });
    void run(
      async () =>
        post("appeal", { noiDung: note, hinhAnh: await uploadEvidence(form) }),
      "Đã gửi kháng nghị.",
      element,
    );
  }
  function submitEvidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const found: Errors = {};
    const note = text(form, "content");
    if (!note) found.content = "Vui lòng nhập nội dung bổ sung.";
    if (files(form).length === 0)
      found.images = "Vui lòng đính kèm ít nhất 1 ảnh hoặc video thực tế.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      async () =>
        post("evidence", { noiDung: note, hinhAnh: await uploadEvidence(form) }),
      "Đã gửi bổ sung.",
      element,
    );
  }
  function submitStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const found: Errors = {};
    if (!next) found.next = "Vui lòng chọn bước xử lý.";
    const choosesPlan =
      next === "ACCEPTED" && (status !== "APPEALED" || str(c.khangNghiBoi) === "BUYER");
    if (choosesPlan && !text(form, "resolution"))
      found.resolution = "Vui lòng chọn phương án giải quyết.";
    if (!text(form, "reason")) found.reason = "Vui lòng nhập hướng dẫn / lý do / kết quả.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () =>
        send(`/api/complaints/${id}/status`, "PATCH", {
          trangThai: next,
          lyDo: text(form, "reason"),
          phuongAnXuLy: choosesPlan ? text(form, "resolution") : null,
        }),
      "Đã cập nhật khiếu nại.",
      element,
    );
  }
  function submitReplacement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const found: Errors = {};
    if (!text(form, "note")) found.note = "Vui lòng nhập ghi chú giao hàng.";
    if (!text(form, "expiry")) found.expiry = "Vui lòng nhập hạn sử dụng của sản phẩm thay thế.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () =>
        post("replacement", {
          maVanDon: text(form, "tracking") || null,
          ghiChu: text(form, "note"),
          hinhThuc: text(form, "method") || "SHIP",
          hanSuDungHangDoi: text(form, "expiry"),
          maLoHangDoi: text(form, "lot") || null,
        }),
      "Đã ghi nhận giao hàng đổi.",
      element,
    );
  }

  function submitShortage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const reason = text(form, "reason");
    const note = text(form, "note");
    const found: Errors = {};
    if (!reason) found.reason = "Vui lòng chọn lý do.";
    if (reason === "OTHER" && note.length < 10) found.note = "Vui lòng nêu rõ lý do (ít nhất 10 ký tự).";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () => post("replacement/unavailable", { lyDo: reason, ghiChu: note || null }),
      "Đã báo cho người mua. Người mua sẽ chọn hoàn tiền vào ví hoặc nhờ quản trị viên xem xét.",
      element,
    );
  }
  function submitDeclineRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const note = text(form, "content");
    if (!note) return invalid(element, { content: "Vui lòng cho biết vì sao bạn không đồng ý hoàn tiền." });
    if (note.length < 10) return invalid(element, { content: "Vui lòng mô tả rõ hơn (ít nhất 10 ký tự)." });
    void run(
      async () => post("replacement/decline-refund", { noiDung: note, hinhAnh: await uploadEvidence(form) }),
      "Đã chuyển cho quản trị viên xem xét.",
      element,
    );
  }
  function submitInspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const result = text(form, "result");
    const note = text(form, "note");
    const amount = text(form, "quantity");
    const found: Errors = {};
    if (!result) found.result = "Vui lòng chọn kết quả kiểm tra.";
    if (result === "NOT_RESELLABLE" && note.length < 5) found.note = "Vui lòng ghi rõ tình trạng hàng.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () =>
        post("returned-goods", {
          ketQua: result,
          soLuong: amount ? Number(amount) : null,
          ghiChu: note || null,
        }),
      result === "RESELLABLE"
        ? "Đã cộng hàng trả về vào tồn kho của lô (hạn sử dụng giữ nguyên)."
        : "Đã ghi nhận hàng trả về không đủ điều kiện bán lại. Tồn kho không đổi.",
      element,
    );
  }

  const gallery = (rows: Raw[]) =>
    rows.length > 0 && (
      <div className="cd-gallery">
        {rows.map((image) => (
          <PrivateMedia key={num(image.maHinhAnh)} src={str(image.url)}
            alt="Bằng chứng khiếu nại" video={isVideoUrl(str(image.url))} />
        ))}
      </div>
    );
  const sellerNoteTitle: Record<string, string> = {
    IN_REVIEW: "Phản hồi của người bán",
    APPEALED: "Kháng nghị của người bán",
    ACCEPTED: "Người bán đồng ý kết quả",
  };

  return (
    <div className="cd cd-detail">
      <section className="cd-card cd-head">
        <div className="cd-head-top">
          <span className="cd-id">#{id}</span>
          <span className={`cd-status ${statusTone(status)}`}>{label[status] || status}</span>
        </div>
        <h2 className="cd-title">{str(c.tieuDe)}</h2>
        <p className="cd-sub">
          {[
            kindLabel(c),
            complaintTypes[str(c.loaiKhieuNai)],
            plan && plan !== "REJECT"
              ? `Phương án: ${resolutions[plan]}`
              : wanted
                ? `Người mua muốn: ${resolutions[wanted]}`
                : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="cd-stepper" aria-label="Tiến trình xử lý">
          {stages.labels.map((name, i) => (
            <div
              key={name}
              className={
                "cd-step" + (i < stages.index ? " done" : i === stages.index ? " current" : "")
              }
            >
              {name}
            </div>
          ))}
        </div>
      </section>

      <div className="cd-columns">
      <div className="cd-main">
      <section className="cd-card cd-action">
        <div className={`cd-callout ${guide.tone}`} role="status">
          <b>{guide.title}</b>
          {guide.body && <span>{guide.body}</span>}
        </div>
        {buyerCanWithdraw &&
          (panel === "withdraw" ? (
            <form noValidate onSubmit={submitWithdraw} className="cd-form">
              <TextField
                name="content"
                title={tierOne ? "Lý do rút yêu cầu" : "Lý do rút khiếu nại"}
                required={false}
                help="Rút rồi bạn chỉ được gửi lại một lần nữa cho sản phẩm này, trong thời hạn gửi yêu cầu."
              />
              <div className="cd-buttons">
                <button className="cd-btn primary" disabled={busy}>
                  {busy ? "Đang gửi…" : tierOne ? "Xác nhận rút yêu cầu" : "Xác nhận rút khiếu nại"}
                </button>
                <button type="button" className="cd-btn" disabled={busy} onClick={() => setPanel("")}>
                  Quay lại
                </button>
              </div>
            </form>
          ) : (
            <div className="cd-buttons">
              <button className="cd-btn" disabled={busy} onClick={() => setPanel("withdraw")}>
                {tierOne ? "Rút yêu cầu" : "Rút khiếu nại"}
              </button>
            </div>
          ))}


        <RefundProgress complaint={c} role={role} refresh={refresh} />

        {sellerCanRespond && (
          <form noValidate onSubmit={submitResponse} className="cd-form">
            <div className="cd-field">
              <div className="cd-label" id="cd-stance-label">
                Quan điểm của bạn <small>(bắt buộc, chọn một)</small>
              </div>
              <div
                role="radiogroup"
                aria-labelledby="cd-stance-label"
                className={"cd-choices" + (errors.stance ? " invalid" : "")}
              >
                {(tierOne ? TIER_ONE_STANCES(wanted) : STANCES).map((s) => (
                  <label className="cd-choice" key={s.id}>
                    <input
                      type="radio"
                      name="stance"
                      value={s.id}
                      checked={stance === s.id}
                      onChange={() => {
                        setStance(s.id);
                        clear("stance");
                      }}
                    />
                    <span className="cd-choice-body">
                      <b>{s.title}</b>
                      <span>{s.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              {errors.stance && (
                <p className="cd-error" role="alert">
                  {errors.stance}
                </p>
              )}
            </div>
            {stance === "AGREE" && !tierOne && (
              <div className="cd-field">
                <div className="cd-label" id="cd-proposal-label">
                  Bạn đề nghị xử lý thế nào? <small>(bắt buộc, chọn một)</small>
                </div>
                <div
                  role="radiogroup"
                  aria-labelledby="cd-proposal-label"
                  className={"cd-choices three" + (errors.proposal ? " invalid" : "")}
                >
                  {PROPOSALS.map((p) => (
                    <label className="cd-choice" key={p.id}>
                      <input
                        type="radio"
                        name="proposal"
                        value={p.id}
                        checked={proposal === p.id}
                        onChange={() => {
                          setProposal(p.id);
                          clear("proposal");
                        }}
                      />
                      <span className="cd-choice-body">
                        <b>{p.title}</b>
                        <span>{p.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {errors.proposal && (
                  <p className="cd-error" role="alert">
                    {errors.proposal}
                  </p>
                )}
              </div>
            )}
            {stance === "DISAGREE" && (
              <>
                <TextField
                  name="content"
                  title="Lý do bạn không đồng ý"
                  required
                  help="Ví dụ: hàng được đóng gói và giao thế nào, hạn dùng khi giao."
                  error={errors.content}
                  onInput={() => clear("content")}
                />
                <MediaField
                  required
                  error={errors.images}
                  onPick={() => clear("images")}
                />
              </>
            )}
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang gửi…" : "Gửi phản hồi"}
              </button>
            </div>
          </form>
        )}

        {sellerCanAppeal &&
          (appealing ? (
            <form noValidate onSubmit={submitAppeal} className="cd-form">
              <TextField
                name="content"
                title="Lý do kháng nghị"
                help="Chỉ kháng nghị được một lần. Hãy nêu rõ vì sao bạn không đồng ý kết quả."
                error={errors.content}
                onInput={() => clear("content")}
              />
              <MediaField />
              <div className="cd-buttons">
                <button className="cd-btn primary" disabled={busy}>
                  {busy ? "Đang gửi…" : "Gửi kháng nghị"}
                </button>
                <button
                  type="button"
                  className="cd-btn"
                  disabled={busy}
                  onClick={() => {
                    setAppealing(false);
                    setErrors({});
                  }}
                >
                  Quay lại
                </button>
              </div>
            </form>
          ) : (
            <div className="cd-buttons">
              <button
                className="cd-btn primary"
                disabled={busy}
                onClick={() =>
                  void run(() => post("seller-accept"), "Đã ghi nhận bạn đồng ý với kết quả.")
                }
              >
                Đồng ý kết quả
              </button>
              <button className="cd-btn" disabled={busy} onClick={() => setAppealing(true)}>
                Kháng nghị
              </button>
            </div>
          ))}

        {buyerCanAddEvidence && (
          <form noValidate onSubmit={submitEvidence} className="cd-form">
            <TextField
              name="content"
              title="Nội dung bổ sung"
              error={errors.content}
              onInput={() => clear("content")}
            />
            <MediaField required error={errors.images} onPick={() => clear("images")} />
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang gửi…" : "Gửi bổ sung"}
              </button>
            </div>
          </form>
        )}

        {buyerCanConfirm && panel !== "notReceived" && (
          <div className="cd-buttons">
            <button
              className="cd-btn primary"
              disabled={busy}
              onClick={() =>
                void run(() => post("replacement/confirm"), "Đã xác nhận nhận hàng đổi.")
              }
            >
              {busy ? "Đang gửi…" : "Tôi đã nhận được hàng đổi"}
            </button>
            {buyerCanReportMissing && (
              <button className="cd-btn" disabled={busy} onClick={() => setPanel("notReceived")}>
                Tôi chưa nhận được hàng
              </button>
            )}
          </div>
        )}
        {buyerCanReportMissing && panel === "notReceived" && (
          <form noValidate onSubmit={submitNotReceived} className="cd-form">
            <TextField
              name="content"
              title="Bạn gặp vấn đề gì với hàng đổi?"
              help="Ví dụ: chưa thấy ai giao, hoặc hàng giao không đúng. Quản trị viên sẽ xác minh với cửa hàng."
              error={errors.content}
              onInput={() => clear("content")}
            />
            <MediaField error={errors.images} onPick={() => clear("images")} />
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang gửi…" : "Báo chưa nhận được hàng"}
              </button>
              <button type="button" className="cd-btn" disabled={busy} onClick={() => setPanel("")}>
                Quay lại
              </button>
            </div>
          </form>
        )}

        {buyerCanReview &&
          (panel === "review" ? (
            <form noValidate onSubmit={submitReview} className="cd-form">
              <TextField
                name="content"
                title="Vì sao bạn không đồng ý với kết quả?"
                help="Chỉ được yêu cầu xem xét lại một lần. Một quản trị viên khác sẽ xem lại."
                error={errors.content}
                onInput={() => clear("content")}
              />
              <MediaField error={errors.images} onPick={() => clear("images")} />
              <div className="cd-buttons">
                <button className="cd-btn primary" disabled={busy}>
                  {busy ? "Đang gửi…" : "Gửi đề nghị xem xét lại"}
                </button>
                <button type="button" className="cd-btn" disabled={busy} onClick={() => setPanel("")}>
                  Quay lại
                </button>
              </div>
            </form>
          ) : (
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy} onClick={() => setPanel("review")}>
                Yêu cầu xem xét lại
              </button>
            </div>
          ))}

        {buyerMustChoose &&
          (panel === "declineRefund" ? (
            <form noValidate onSubmit={submitDeclineRefund} className="cd-form">
              <TextField
                name="content"
                title="Vì sao bạn không đồng ý hoàn tiền?"
                help="Quản trị viên sẽ xem lý do của hai bên rồi quyết định. Hồ sơ trở thành khiếu nại."
                error={errors.content}
                onInput={() => clear("content")}
              />
              <MediaField error={errors.images} onPick={() => clear("images")} />
              <div className="cd-buttons">
                <button className="cd-btn primary" disabled={busy}>
                  {busy ? "Đang gửi…" : "Nhờ quản trị viên xem xét"}
                </button>
                <button type="button" className="cd-btn" disabled={busy} onClick={() => setPanel("")}>
                  Quay lại
                </button>
              </div>
            </form>
          ) : (
            <div className="cd-buttons">
              <button
                className="cd-btn primary"
                disabled={busy}
                onClick={() =>
                  void run(() => post("replacement/accept-refund"), "Đã chuyển sang hoàn tiền vào Ví StillGood.")
                }
              >
                {busy ? "Đang gửi…" : "Chuyển sang hoàn tiền vào Ví StillGood"}
              </button>
              <button className="cd-btn" disabled={busy} onClick={() => setPanel("declineRefund")}>
                Tôi không đồng ý, nhờ quản trị viên
              </button>
            </div>
          ))}

        {sellerCanReportShortage &&
          (panel === "shortage" ? (
            <form noValidate onSubmit={submitShortage} className="cd-form">
              <div className={"cd-field" + (errors.reason ? " invalid" : "")}>
                <label className="cd-label" htmlFor="cd-shortage">
                  Vì sao không thể đổi hàng? <small>(bắt buộc)</small>
                </label>
                <select id="cd-shortage" name="reason" defaultValue="" onChange={() => clear("reason")}>
                  <option value="">Chọn lý do</option>
                  <option value="OUT_OF_STOCK">Hết hàng</option>
                  <option value="NO_SUITABLE_LOT">Không còn lô phù hợp (hạn sử dụng)</option>
                  <option value="OTHER">Lý do khác</option>
                </select>
                {errors.reason && (
                  <p className="cd-error" role="alert">
                    {errors.reason}
                  </p>
                )}
              </div>
              <TextField
                name="note"
                title="Ghi chú"
                required={false}
                help="Người mua sẽ thấy nội dung này. Hãy nêu rõ nếu chọn lý do khác."
                error={errors.note}
                onInput={() => clear("note")}
              />
              <div className="cd-buttons">
                <button className="cd-btn primary" disabled={busy}>
                  {busy ? "Đang gửi…" : "Báo cho người mua"}
                </button>
                <button type="button" className="cd-btn" disabled={busy} onClick={() => setPanel("")}>
                  Quay lại
                </button>
              </div>
            </form>
          ) : (
            <div className="cd-buttons">
              <button className="cd-btn" disabled={busy} onClick={() => setPanel("shortage")}>
                Cửa hàng không có hàng thay thế
              </button>
            </div>
          ))}

        {sellerCanShip && (
          <form noValidate onSubmit={submitReplacement} className="cd-form">
            <div className="cd-field">
              <label className="cd-label" htmlFor="cd-method">
                Hình thức giao <small>(bắt buộc)</small>
              </label>
              <select id="cd-method" name="method" defaultValue="SHIP">
                <option value="SHIP">Gửi đi (vận chuyển)</option>
                <option value="HAND">Trao trực tiếp</option>
              </select>
            </div>
            <div className="cd-field">
              <label className="cd-label" htmlFor="cd-tracking">
                Mã vận đơn <small>(không bắt buộc, hệ thống không kiểm chứng)</small>
              </label>
              <input id="cd-tracking" type="text" name="tracking" maxLength={100} />
            </div>
            <div className={"cd-field" + (errors.expiry ? " invalid" : "")}>
              <label className="cd-label" htmlFor="cd-expiry">
                Hạn sử dụng của sản phẩm thay thế <small>(bắt buộc)</small>
              </label>
              <input id="cd-expiry" type="date" name="expiry" onInput={() => clear("expiry")} />
              {errors.expiry && (
                <p className="cd-error" role="alert">
                  {errors.expiry}
                </p>
              )}
            </div>
            <div className="cd-field">
              <label className="cd-label" htmlFor="cd-lot">
                Mã lô hàng đổi <small>(không bắt buộc)</small>
              </label>
              <input id="cd-lot" type="text" name="lot" maxLength={50} />
            </div>
            <TextField
              name="note"
              title="Ghi chú giao hàng"
              help="Ví dụ: ngày giờ gửi, đơn vị vận chuyển hoặc người nhận. Người mua sẽ xác nhận khi nhận được."
              error={errors.note}
              onInput={() => clear("note")}
            />
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Xác nhận đã giao hàng đổi"}
              </button>
            </div>
          </form>
        )}

        {staff && status === "RESOLVING" && replaced && !delivered && (
          <form noValidate onSubmit={submitReplacement} className="cd-form">
            <div className="cd-field">
              <label className="cd-label" htmlFor="cd-tracking">
                Mã vận đơn <small>(không bắt buộc)</small>
              </label>
              <input id="cd-tracking" type="text" name="tracking" maxLength={100} />
            </div>
            <div className={"cd-field" + (errors.expiry ? " invalid" : "")}>
              <label className="cd-label" htmlFor="cd-expiry">
                Hạn sử dụng của sản phẩm thay thế <small>(bắt buộc)</small>
              </label>
              <input id="cd-expiry" type="date" name="expiry" onInput={() => clear("expiry")} />
              {errors.expiry && (
                <p className="cd-error" role="alert">
                  {errors.expiry}
                </p>
              )}
            </div>
            <div className="cd-field">
              <label className="cd-label" htmlFor="cd-lot">
                Mã lô hàng đổi <small>(không bắt buộc)</small>
              </label>
              <input id="cd-lot" type="text" name="lot" maxLength={50} />
            </div>
            <TextField
              name="note"
              title="Ghi chú giao hàng"
              error={errors.note}
              onInput={() => clear("note")}
            />
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Xác nhận đã giao hàng đổi"}
              </button>
            </div>
          </form>
        )}

        {goodsToInspect && (
          <form noValidate onSubmit={submitInspect} className="cd-form">
            <p className="cd-help">
              Hàng người mua trả về chưa được tính vào tồn kho. Chỉ hàng còn nguyên vẹn, còn hạn mới được bán lại; hạn sử dụng giữ theo lô gốc.
            </p>
            <div className={"cd-field" + (errors.result ? " invalid" : "")}>
              <label className="cd-label" htmlFor="cd-inspect">
                Kết quả kiểm tra hàng trả về <small>(bắt buộc)</small>
              </label>
              <select id="cd-inspect" name="result" defaultValue="" onChange={() => clear("result")}>
                <option value="">Chọn kết quả</option>
                <option value="RESELLABLE">Còn nguyên vẹn, bán lại được</option>
                <option value="NOT_RESELLABLE">Hỏng / mất niêm phong / không bán lại được</option>
              </select>
              {errors.result && (
                <p className="cd-error" role="alert">
                  {errors.result}
                </p>
              )}
            </div>
            <div className="cd-field">
              <label className="cd-label" htmlFor="cd-inspect-qty">
                Số lượng trả về <small>(để trống = toàn bộ sản phẩm trong đơn)</small>
              </label>
              <input id="cd-inspect-qty" type="number" name="quantity" min={1} step={1} />
            </div>
            <TextField
              name="note"
              title="Tình trạng hàng"
              required={false}
              error={errors.note}
              onInput={() => clear("note")}
            />
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Ghi nhận kết quả kiểm tra"}
              </button>
            </div>
          </form>
        )}

        {staff && options.length > 0 && (
          <form noValidate onSubmit={submitStatus} className="cd-form">
            <div className={"cd-field" + (errors.next ? " invalid" : "")}>
              <label className="cd-label" htmlFor="cd-next">
                Bước xử lý tiếp theo <small>(bắt buộc)</small>
              </label>
              <select
                id="cd-next"
                value={next}
                onChange={(e) => {
                  setNext(e.target.value);
                  clear("next");
                }}
              >
                <option value="">Chọn bước xử lý</option>
                {options.map((value) => (
                  <option value={value} key={value}>
                    {stepLabel(status, value, str(c.khangNghiBoi) === "BUYER")}
                  </option>
                ))}
              </select>
              {errors.next && (
                <p className="cd-error" role="alert">
                  {errors.next}
                </p>
              )}
            </div>
            {next === "ACCEPTED" && (status !== "APPEALED" || str(c.khangNghiBoi) === "BUYER") && (
              <div className={"cd-field" + (errors.resolution ? " invalid" : "")}>
                <label className="cd-label" htmlFor="cd-resolution">
                  Phương án giải quyết <small>(bắt buộc)</small>
                </label>
                <select
                  id="cd-resolution"
                  name="resolution"
                  onChange={() => clear("resolution")}
                >
                  <option value="">Chọn phương án</option>
                  {Object.entries(resolutions)
                    .filter(([code]) => code !== "REJECT" && code !== "PARTIAL_REFUND")
                    .map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                </select>
                {errors.resolution && (
                  <p className="cd-error" role="alert">
                    {errors.resolution}
                  </p>
                )}
              </div>
            )}
            <TextField
              name="reason"
              title="Hướng dẫn / lý do / kết quả"
              help="Người mua sẽ đọc được nội dung này."
              error={errors.reason}
              onInput={() => clear("reason")}
            />
            <div className="cd-buttons">
              <button className="cd-btn primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Cập nhật xử lý"}
              </button>
            </div>
          </form>
        )}

        {message && (
          <p role="status" className="cd-toast">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="cd-alert">
            {error}
          </p>
        )}
      </section>

      <section className="cd-card">
        <h3>Nội dung khiếu nại</h3>
        <p className="cd-text">{str(c.noiDung)}</p>
        {gallery(buyerImages)}
      </section>

      {sellerNotes.length > 0 && (
        <section className="cd-card">
          <h3>Phía người bán</h3>
          {str(c.nguoiBanQuanDiem) && (
            <p className="cd-badges">
              <span className={"cd-status " + (str(c.nguoiBanQuanDiem) === "AGREE" ? "ok" : "bad")}>
                {str(c.nguoiBanQuanDiem) === "AGREE" ? "Người bán đồng ý" : "Người bán không đồng ý"}
              </span>
              {str(c.nguoiBanDeNghi) && (
                <span className="cd-tag">Đề nghị: {resolutions[str(c.nguoiBanDeNghi)]}</span>
              )}
            </p>
          )}
          {sellerNotes.map((h) => (
            <div className="cd-quote" key={num(h.maLichSu)}>
              <small>
                {sellerNoteTitle[str(h.trangThaiMoi)] ?? "Người bán"} ·{" "}
                {formatDateTime(h.thoiGian)}
              </small>
              <p className="cd-text">{str(h.ghiChu)}</p>
            </div>
          ))}
          {gallery(sellerImages)}
        </section>
      )}

      {unavailable && replaced && !delivered && (
        <section className="cd-card">
          <h3>Cửa hàng chưa thể đổi hàng</h3>
          <p className="cd-text">
            {`Lý do: ${unavailableReason[str(c.doiHangKhongCoLyDo)] ?? "không có hàng thay thế"} (báo lúc ${formatDateTime(c.doiHangKhongCoLuc)}).`}
            {str(c.doiHangKhongCoGhiChu) ? `\n${str(c.doiHangKhongCoGhiChu)}` : ""}
            {"\nChưa có hàng nào được đánh dấu là đã đổi."}
          </p>
        </section>
      )}

      {plan === "REPLACE" && str(c.hangTraTrangThai) && (
        <section className="cd-card">
          <h3>Hàng trả về</h3>
          <p className="cd-text">
            {goodsLabel[str(c.hangTraTrangThai)]}
            {c.hangTraKiemTraLuc ? ` · ${formatDateTime(c.hangTraKiemTraLuc)}` : ""}
            {c.hangTraDaCongKho === true ? `\nĐã cộng ${num(c.hangTraSoLuong)} sản phẩm vào tồn kho của lô; hạn sử dụng giữ nguyên.` : ""}
            {str(c.hangTraGhiChu) ? `\n${str(c.hangTraGhiChu)}` : ""}
          </p>
        </section>
      )}

      {replaced && delivered && (
        <section className="cd-card">
          <h3>Giao hàng đổi</h3>
          <p className="cd-text">
            Giao lúc {formatDateTime(c.doiHangGiaoLuc)}
            {str(c.doiHangMaVanDon) ? ` · Mã vận đơn ${str(c.doiHangMaVanDon)}` : ""}
            {str(c.doiHangGhiChu) ? `\n${str(c.doiHangGhiChu)}` : ""}
            {received
              ? `\nNgười mua đã xác nhận nhận hàng lúc ${formatDateTime(c.doiHangNhanLuc)}.`
              : c.doiHangXacMinhLuc
                ? `\nQuản trị viên đã xác minh hàng đổi được giao lúc ${formatDateTime(c.doiHangXacMinhLuc)}: ${str(c.doiHangXacMinhGhiChu)}`
                : c.doiHangChuaNhanLuc
                  ? `\nNgười mua báo chưa nhận được hàng lúc ${formatDateTime(c.doiHangChuaNhanLuc)}: ${str(c.doiHangChuaNhanGhiChu)}\nChờ quản trị viên xác minh.`
                  : "\nChờ người mua xác nhận đã nhận hàng."}
          </p>
        </section>
      )}

      </div>
      <aside className="cd-side">
        <section className="cd-card">
          <h3>Thông tin</h3>
          <dl className="cd-facts">
            <div>
              <dt>Sản phẩm</dt>
              <dd>{str(item.tenSanPhamSnapshot) || "—"}</dd>
            </div>
            <div>
              <dt>Đơn hàng</dt>
              <dd>#{num(item.maDonHang)}</dd>
            </div>
            <div>
              <dt>Gửi lúc</dt>
              <dd>{formatDateTime(c.ngayTao)}</dd>
            </div>
            {status === "AWAITING_SELLER" && !!c.hanPhanHoiNguoiBan && (
              <div>
                <dt>Hạn phản hồi</dt>
                <dd>{formatDateTime(c.hanPhanHoiNguoiBan)}</dd>
              </div>
            )}
          </dl>
        </section>
        <section className="cd-card">
          <h3>Lịch sử xử lý</h3>
          <ul className="cd-timeline">
            {[...history].reverse().map((h) => (
              <li key={num(h.maLichSu)}>
                <b>{label[str(h.trangThaiMoi)] || str(h.trangThaiMoi)}</b>
                <small>
                  {actorName(h)}
                  {actorName(h) ? " · " : ""}
                  {formatDateTime(h.thoiGian)}
                </small>
                {str(h.ghiChu) && <p>{str(h.ghiChu)}</p>}
              </li>
            ))}
          </ul>
        </section>
      </aside>
      </div>
    </div>
  );
}
