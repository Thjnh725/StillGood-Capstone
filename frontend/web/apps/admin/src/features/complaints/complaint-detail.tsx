import { PrivateMedia } from "../../../../../packages/shared/private-media";
import { useState, type FormEvent } from "react";
import { label, list, num, raw, send, str, uploadImage, type Raw } from "@stillgood/shared/api";
import { StatusBadge } from "../review-ui";
import {
  actorName,
  bandLabels,
  complaintNext,
  complaintTypes,
  escalationReasons,
  exceptionReasons,
  formatDateTime,
  isTierOne,
  isVideoUrl,
  kindLabel,
  parseUtc,
  replacementNeedsVerify,
  replacementSettled,
  resolutionInfo,
  resolutions,
  stagesFor,
  stepInfo,
} from "./feedback-api";
import { RefundPanel } from "./refund-panel";
import { validateEvidence } from "./evidence-validation";

type Tone = "info" | "warn" | "ok" | "bad";
type Errors = Record<string, string>;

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
  // Preselect what the seller offered, or else what the buyer asked for.
  const [resolution, setResolution] = useState(
    () => str(raw(detail.complaint).nguoiBanDeNghi) || str(raw(detail.complaint).phuongAnMongMuon),
  );
  const [verifyResult, setVerifyResult] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const id = num(c.maKhieuNai);
  const status = str(c.trangThai);
  const plan = str(c.phuongAnXuLy);
  const tierOne = isTierOne(c);
  const appealedByBuyer = str(c.khangNghiBoi) === "BUYER";
  const staff = ["Staff", "Admin"].includes(role);
  // Fixed at mount: deadlines are only shown and used to hide steps; the API enforces them.
  const [now] = useState(Date.now);
  const time = (value: unknown) => parseUtc(value)?.getTime() ?? null;
  const sellerDeadline = time(c.hanPhanHoiNguoiBan);
  const appealDeadline = time(c.hanKhangNghi);
  const evidenceDeadline = time(c.hanBoSungBangChung);
  const ackDeadline = time(c.hanTiepNhan);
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
  const replaced = plan === "REPLACE";
  const delivered = !!c.doiHangGiaoLuc;
  const unavailable = !!c.doiHangKhongCoLuc;
  // Goods that came back are put on sale again only after the store or staff inspected them.
  const goodsToInspect = plan === "REPLACE" && str(c.hangTraTrangThai) === "AWAITING_INSPECTION";
  const received = !!c.doiHangNhanLuc;
  // A replacement is finished only when the buyer confirms receipt or an admin verifies it; time passing never counts.
  const settled = replacementSettled(c);
  const needsVerify = replacementNeedsVerify(c);
  const replacementWaiting = status === "RESOLVING" && replaced && !settled;
  // The seller is asked once: after that the step is no longer offered. Accepting needs the seller to have been asked.
  const askedSeller = list(detail.history).some(
    (h) => str(h.trangThaiMoi) === "AWAITING_SELLER",
  );
  // Steps offered now. The API enforces the same rules; hiding them here avoids offering a step that will be refused.
  const options = (complaintNext[status] ?? []).filter(
    (value) =>
      !(value === "RESOLVING" && appealOpen) &&
      // A tier-1 request is between buyer and seller; an admin steps in only once it becomes a complaint.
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
  const stance = str(c.nguoiBanQuanDiem);
  const wanted = str(c.phuongAnMongMuon);
  const escalated = str(c.lenTangLyDo);
  const itemValue = num(item.donGia) * num(item.soLuong);

  // What the person handling this complaint should do now.
  function guidance(): { tone: Tone; title: string; body: string } {
    switch (status) {
      case "SUBMITTED": {
        const late = ackDeadline != null && now > ackDeadline;
        if (c.laNgoaiLe === true)
          return {
            tone: late ? "warn" : "info",
            title: `Báo cáo vấn đề đặc biệt: ${exceptionReasons[str(c.lyDoNgoaiLe)]?.title ?? ""}${late ? " (quá hạn tiếp nhận)" : ""}`,
            body: "Báo cáo này không tự động được hoàn tiền hay đổi trả. Xem bằng chứng, hỏi ý kiến người bán (cần làm trước khi chấp nhận) hoặc hỏi thêm người mua, rồi quyết định. Có thể từ chối ngay nếu không hợp lệ. Lỗi an toàn thực phẩm cần xử lý sớm.",
          };
        return {
          tone: late ? "warn" : "info",
          title: late ? "Khiếu nại mới, đã quá hạn tiếp nhận" : "Khiếu nại mới, chờ tiếp nhận",
          body: "Hỏi ý kiến người bán (cần làm trước khi chấp nhận), hỏi thêm người mua nếu bằng chứng chưa rõ, hoặc từ chối ngay nếu khiếu nại không hợp lệ.",
        };
      }
      case "AWAITING_SELLER":
        if (tierOne)
          return {
            tone: "info",
            title: "Yêu cầu đổi/hoàn đang chờ người bán phản hồi",
            body: `Người mua muốn ${resolutions[wanted]?.toLowerCase() ?? "đổi/hoàn"}. Hai bên tự giải quyết; bạn chỉ cần vào khi người bán từ chối hoặc quá hạn (${formatDateTime(c.hanPhanHoiNguoiBan) || "chưa đặt"}), lúc đó yêu cầu tự chuyển thành khiếu nại.`,
          };
        return sellerTimeLeft || sellerDeadline == null
          ? {
              tone: "info",
              title: "Đang chờ người bán phản hồi",
              body: `Hạn phản hồi: ${formatDateTime(c.hanPhanHoiNguoiBan) || "chưa đặt"}. Khi người bán trả lời hoặc hết hạn, khiếu nại tự chuyển sang xác minh.`,
            }
          : {
              tone: "warn",
              title: "Người bán đã quá hạn phản hồi",
              body: "Hệ thống sẽ tự chuyển sang xác minh ít phút nữa. Bạn cũng có thể chuyển ngay.",
            };
      case "NEEDS_EVIDENCE":
        return {
          tone: "info",
          title: "Đang chờ người mua bổ sung bằng chứng",
          body: `Hạn bổ sung: ${formatDateTime(c.hanBoSungBangChung)}${
            evidenceDeadline != null && now > evidenceDeadline ? " (đã quá hạn, khiếu nại sắp tự đóng)" : ". Quá hạn khiếu nại sẽ tự đóng."
          }`,
        };
      case "IN_REVIEW":
        if (escalated)
          return {
            tone: "warn",
            title: `Yêu cầu đã chuyển thành khiếu nại: ${(escalationReasons[escalated] ?? "").toLowerCase()}`,
            body: `Người mua muốn ${resolutions[wanted]?.toLowerCase() ?? "đổi/hoàn"}. So sánh bằng chứng của hai bên rồi chấp nhận, từ chối, hoặc hỏi thêm người mua. Chưa có phí hay điểm vi phạm nào cho đến khi bạn chấp nhận và việc đổi/hoàn hoàn tất.`,
          };
        if (!askedSeller)
          return {
            tone: "warn",
            title: "Chưa hỏi ý kiến người bán",
            body: "Muốn chấp nhận khiếu nại, hãy chuyển cho người bán phản hồi trước. Nếu khiếu nại không hợp lệ, bạn có thể từ chối ngay.",
          };
        if (stance === "AGREE")
          return {
            tone: "ok",
            title: "Người bán đồng ý với khiếu nại",
            body: `Người bán đề nghị: ${resolutions[str(c.nguoiBanDeNghi)] || "chưa nêu"}. Chấp nhận để giải quyết ngay (người bán không cần chờ và không kháng nghị nữa).`,
          };
        if (stance === "DISAGREE")
          return {
            tone: "warn",
            title: "Tranh chấp: người bán không đồng ý",
            body: "So sánh bằng chứng của hai bên bên dưới. Bạn có thể yêu cầu người mua phản hồi lại (chọn Cần bổ sung bằng chứng), từ chối nếu người bán có lý, hoặc chấp nhận (người bán còn quyền kháng nghị).",
          };
        return {
          tone: "info",
          title: "Đã đủ thông tin để quyết định",
          body: "Xem nội dung của người mua và phản hồi của người bán, rồi chấp nhận hoặc từ chối.",
        };
      case "ACCEPTED":
        return appealOpen
          ? {
              tone: "info",
              title: "Đã chấp nhận, đang trong thời gian người bán có thể kháng nghị",
              body: `Người bán có thể kháng nghị đến ${formatDateTime(c.hanKhangNghi)}. Chuyển sang giải quyết khi hết hạn hoặc người bán đồng ý.`,
            }
          : {
              tone: "ok",
              title: "Đã chấp nhận, có thể bắt đầu giải quyết",
              body: appealed
                ? "Kháng nghị đã được xem xét và kết quả được giữ nguyên."
                : sellerAccepted
                  ? "Người bán đã đồng ý kết quả."
                  : "Đã hết hạn kháng nghị của người bán.",
            };
      case "APPEALED":
        return appealedByBuyer
          ? {
              tone: "warn",
              title: "Người mua yêu cầu xem xét lại khiếu nại bị từ chối",
              body: "Xem lý do bên dưới. Chấp nhận để đảo ngược quyết định (chọn cách giải quyết), hoặc giữ nguyên từ chối: đây là lần xem xét cuối. Người đã từ chối ban đầu không tự xem xét khi còn quản trị viên khác.",
            }
          : {
              tone: "warn",
              title: "Người bán kháng nghị kết quả",
              body: "Xem lý do kháng nghị bên dưới. Người đã quyết định ban đầu không tự xem xét khi còn quản trị viên khác.",
            };
      case "RESOLVING":
        if (replaced && !delivered)
          return tierOne
            ? {
                tone: "info",
                title: "Người bán đã đồng ý đổi hàng, chờ họ giao",
                body: `Người bán ghi nhận việc giao hàng đổi${c.hanGiaoHangDoi ? ` trước ${formatDateTime(c.hanGiaoHangDoi)}` : ""}; quá hạn yêu cầu tự chuyển thành khiếu nại. Bạn không cần làm gì.`,
              }
            : {
                tone: "info",
                title: "Bước 1: Cửa hàng giao sản phẩm thay thế cho người mua",
                body: "Sau khi sản phẩm thay thế đã được gửi đi, bạn ghi lại ở bên dưới (mã vận đơn nếu có). Người mua sẽ nhận thông báo để xác nhận đã nhận hàng.",
              };
        if (replaced && needsVerify)
          return {
            tone: "warn",
            title: "Cần xác minh việc giao hàng đổi",
            body: c.doiHangChuaNhanLuc
              ? "Người mua báo chưa nhận được hàng. Xem ghi chú bên dưới, liên hệ hai bên rồi chọn kết quả xác minh. Hệ thống không tự coi là đã nhận."
              : "Đã quá 5 ngày mà người mua chưa xác nhận. Hệ thống không tự coi là đã nhận: hãy xác minh với hai bên rồi chọn kết quả.",
          };
        if (replaced)
          return {
            tone: settled ? "ok" : "info",
            title: settled ? "Hàng đổi đã được xác nhận" : "Bước 2: Chờ người mua xác nhận đã nhận hàng",
            body: settled
              ? tierOne
                ? "Hồ sơ sẽ tự đóng."
                : "Bạn có thể đánh dấu khiếu nại là đã giải quyết xong."
              : "Khi người mua xác nhận (hoặc bạn xác minh sau khi người mua báo chưa nhận / quá 5 ngày không phản hồi), hồ sơ mới hoàn tất. Quá hạn không có nghĩa là đã nhận.",
          };
        return {
          tone: "info",
          title: tierOne ? "Người bán đã đồng ý hoàn tiền: cần chuyển tiền hoàn" : "Hoàn tiền cho người mua",
          body: tierOne
            ? "Hệ thống đã tạo yêu cầu hoàn tiền. Chuyển tiền thật cho người mua rồi xác nhận kèm mã giao dịch hoặc ảnh chứng từ; hồ sơ tự đóng khi hoàn đủ. Không phí, không điểm vi phạm."
            : "Tạo yêu cầu hoàn tiền, chuyển tiền thật, rồi xác nhận kèm mã giao dịch hoặc ảnh chứng từ.",
        };
      case "RESOLVED":
        return { tone: "ok", title: "Đã giải quyết", body: "Đóng khiếu nại để kết thúc." };
      case "REJECTED":
        return {
          tone: "bad",
          title: "Đã từ chối",
          body: c.hanXemXetLaiNguoiMua && !c.nguoiMuaKhangNghi
            ? `Người mua có thể yêu cầu xem xét lại đến ${formatDateTime(c.hanXemXetLaiNguoiMua)}; chỉ đóng sau thời hạn này.`
            : "Đóng khiếu nại để kết thúc.",
        };
      default:
        return {
          tone: "ok",
          title: `${kindLabel(c)} đã đóng`,
          body: str(c.lyDoDong) === "WITHDRAWN" ? "Người mua đã rút yêu cầu." : "Không còn bước nào cần làm.",
        };
    }
  }
  const guide = guidance();

  async function run(
    task: () => Promise<unknown>,
    done: string,
    element?: HTMLFormElement,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
      element?.reset();
      setNext("");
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
  // Accepting picks how the buyer is settled, except when the seller's appeal is upheld (the earlier choice stands).
  const choosesPlan = next === "ACCEPTED" && (status !== "APPEALED" || appealedByBuyer);
  function submitStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const element = event.currentTarget;
    const found: Errors = {};
    const reason = str(form.get("reason")).trim();
    if (!next) found.next = "Vui lòng chọn bạn muốn làm gì tiếp.";
    if (choosesPlan && !resolution)
      found.resolution = "Vui lòng chọn cách giải quyết cho người mua.";
    if (next && !reason)
      found.reason = "Vui lòng nhập ghi chú để người mua hiểu quyết định này.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () =>
        send(`/api/complaints/${id}/status`, "PATCH", {
          trangThai: next,
          lyDo: reason,
          phuongAnXuLy: choosesPlan ? resolution : null,
        }),
      "Đã cập nhật khiếu nại.",
      element,
    );
  }
  // Shows the messages next to the fields and brings the first problem into view.
  function invalid(form: HTMLFormElement, found: Errors) {
    setErrors(found);
    setError("");
    setMessage("");
    window.setTimeout(() => {
      const first = form.querySelector<HTMLElement>(".invalid");
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      first?.querySelector<HTMLElement>("textarea,input")?.focus({ preventScroll: true });
    }, 30);
  }
  const clear = (key: string) =>
    setErrors((old) => {
      if (!old[key]) return old;
      const copy = { ...old };
      delete copy[key];
      return copy;
    });
  function submitReplacement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const element = event.currentTarget;
    const found: Errors = {};
    if (!str(form.get("note")).trim()) found.note = "Vui lòng nhập ghi chú giao hàng.";
    if (!str(form.get("expiry")).trim()) found.expiry = "Vui lòng nhập hạn sử dụng của sản phẩm thay thế.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () =>
        send(`/api/complaints/${id}/replacement`, "POST", {
          maVanDon: str(form.get("tracking")) || null,
          ghiChu: form.get("note"),
          hanSuDungHangDoi: str(form.get("expiry")),
          maLoHangDoi: str(form.get("lot")) || null,
        }),
      "Đã ghi nhận giao hàng đổi.",
      element,
    );
  }
  function submitInspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const element = event.currentTarget;
    const result = str(form.get("result")).trim();
    const note = str(form.get("note")).trim();
    const amount = str(form.get("quantity")).trim();
    const found: Errors = {};
    if (!result) found.result = "Vui lòng chọn kết quả kiểm tra.";
    if (result === "NOT_RESELLABLE" && note.length < 5) found.note = "Vui lòng ghi rõ tình trạng hàng.";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      () =>
        send(`/api/complaints/${id}/returned-goods`, "POST", {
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
  // Settles a replacement that was reported missing or never confirmed. "Received" needs a note and evidence.
  async function submitVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const found: Errors = {};
    const note = str(form.get("verifyNote")).trim();
    const proof = form.get("verifyProof");
    const file = proof instanceof File && proof.size > 0 ? proof : null;
    if (!verifyResult) found.verifyResult = "Vui lòng chọn kết quả xác minh.";
    if (note.length < 10) found.verifyNote = "Vui lòng ghi rõ căn cứ xác minh (ít nhất 10 ký tự).";
    if (verifyResult === "RECEIVED" && !file)
      found.verifyProof = "Vui lòng đính kèm bằng chứng người mua đã nhận hàng (ảnh chụp tin nhắn, biên nhận…).";
    if (Object.keys(found).length) return invalid(element, found);
    void run(
      async () => {
        let bangChungUrl: string | null = null;
        if (file) {
          validateEvidence([file]);
          bangChungUrl = await uploadImage(file, "complaint-images");
        }
        await send(`/api/complaints/${id}/replacement/verify`, "POST", {
          ketQua: verifyResult,
          ghiChu: note,
          bangChungUrl,
        });
        setVerifyResult("");
      },
      "Đã ghi nhận kết quả xác minh.",
      element,
    );
  }
  const gallery = (rows: Raw[]) =>
    rows.length > 0 && (
      <div className="cx-gallery">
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
    <div className="cx-detail">
      <section className="cx-card cx-summary">
        <div className="cx-badges">
          <span className="cx-id">#{id}</span>
          <StatusBadge value={status} />
        </div>
        <h2 className="cx-title">{str(c.tieuDe)}</h2>
        <p className="cx-sub-line">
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
        <dl className="cx-summary-info">
          <div className="cx-summary-product"><dt>Sản phẩm</dt><dd>{str(item.tenSanPhamSnapshot)}</dd></div>
          <div><dt>Mã đơn hàng</dt><dd>#{num(item.maDonHang)}</dd></div>
          <div><dt>Cửa hàng</dt><dd>{str(item.tenCuaHang)}</dd></div>
          <div><dt>Thời gian gửi</dt><dd>{formatDateTime(c.ngayTao)}</dd></div>
          {!!str(c.nhomHanSuDung) && (
            <div>
              <dt>Hạn sử dụng khi nhận</dt><dd>{bandLabels[str(c.nhomHanSuDung)]}
              {c.soNgayConHan != null ? ` (${num(c.soNgayConHan)} ngày)` : ""}
              </dd>
            </div>
          )}
          {!!c.hanGuiKhieuNai && <div><dt>Hạn gửi yêu cầu</dt><dd>{formatDateTime(c.hanGuiKhieuNai)}</dd></div>}
          {c.laNgoaiLe === true && (
            <div><dt>Lý do đặc biệt</dt><dd>{exceptionReasons[str(c.lyDoNgoaiLe)]?.title}</dd></div>
          )}
        </dl>
        <div className="cx-stepper" aria-label="Tiến trình khiếu nại">
          {stages.labels.map((text, i) => (
            <div
              key={text}
              className={
                "cx-step" + (i < stages.index ? " done" : i === stages.index ? " current" : "")
              }
            >
              {text}
            </div>
          ))}
        </div>
      </section>



      {/* Both sides next to each other, so a dispute can be judged at a glance. */}
      <div className="cx-compare">
        <section className="cx-card">
          <h3>Người mua nói</h3>
          <p className="cx-text">{str(c.noiDung)}</p>
          {gallery(buyerImages)}
        </section>

        {(sellerNotes.length > 0 || status === "AWAITING_SELLER" || !!escalated) && (
          <section className="cx-card">
            <h3>Người bán nói</h3>
            {stance && (
              <div className="cx-badges">
                <span className={"cx-tag " + (stance === "AGREE" ? "ok" : "bad")}>
                  {stance === "AGREE" ? "Đồng ý với khiếu nại" : "Không đồng ý"}
                </span>
                {str(c.nguoiBanDeNghi) && (
                  <span className="cx-tag">
                    Đề nghị: {resolutions[str(c.nguoiBanDeNghi)]}
                  </span>
                )}
              </div>
            )}
            {sellerNotes.length === 0 && (
              <p className="small">Người bán chưa phản hồi.</p>
            )}
            {sellerNotes.map((h) => (
              <div className="cx-quote" key={num(h.maLichSu)}>
                <small>
                  {sellerNoteTitle[str(h.trangThaiMoi)] ?? "Người bán"} ·{" "}
                  {formatDateTime(h.thoiGian)}
                </small>
                <p className="cx-text">{str(h.ghiChu)}</p>
              </div>
            ))}
            {gallery(sellerImages)}
          </section>
        )}
      </div>

      {staff &&
        ["PARTIAL_REFUND", "FULL_REFUND"].includes(plan) &&
        ["ACCEPTED", "RESOLVING", "RESOLVED", "CLOSED"].includes(status) && (
          <section className="cx-card">
            <h3>Hoàn tiền</h3>
            <RefundPanel
              complaintId={id}
              maChiTietDonHang={num(c.maChiTietDonHang)}
              maGiaoDich={detail.maGiaoDich == null ? null : num(detail.maGiaoDich)}
              itemValue={itemValue}
              eligible={status === "RESOLVING"}
              status={status}
              onChanged={refresh}
            />
          </section>
        )}

      {unavailable && replaced && !delivered && (
        <section className="cx-card">
          <h3>Cửa hàng chưa thể đổi hàng</h3>
          <p className="cx-text">
            {`Lý do: ${unavailableReason[str(c.doiHangKhongCoLyDo)] ?? "không có hàng thay thế"} (báo lúc ${formatDateTime(c.doiHangKhongCoLuc)}).`}
            {str(c.doiHangKhongCoGhiChu) ? `\n${str(c.doiHangKhongCoGhiChu)}` : ""}
            {"\nChưa có hàng nào được đánh dấu là đã đổi."}
          </p>
        </section>
      )}

      {plan === "REPLACE" && str(c.hangTraTrangThai) && (
        <section className="cx-card">
          <h3>Hàng trả về</h3>
          <p className="cx-text">
            {goodsLabel[str(c.hangTraTrangThai)]}
            {c.hangTraKiemTraLuc ? ` · ${formatDateTime(c.hangTraKiemTraLuc)}` : ""}
            {c.hangTraDaCongKho === true ? `\nĐã cộng ${num(c.hangTraSoLuong)} sản phẩm vào tồn kho của lô; hạn sử dụng giữ nguyên.` : ""}
            {str(c.hangTraGhiChu) ? `\n${str(c.hangTraGhiChu)}` : ""}
          </p>
        </section>
      )}

      {replaced && delivered && (
        <section className="cx-card">
          <h3>Giao hàng đổi</h3>
          <p className="cx-text">
            Giao lúc {formatDateTime(c.doiHangGiaoLuc)}
            {str(c.doiHangMaVanDon) ? ` · Mã vận đơn ${str(c.doiHangMaVanDon)}` : ""}
            {str(c.doiHangGhiChu) ? `\n${str(c.doiHangGhiChu)}` : ""}
            {received
              ? `\nNgười mua đã xác nhận nhận hàng lúc ${formatDateTime(c.doiHangNhanLuc)}.`
              : c.doiHangXacMinhLuc
                ? `\nQuản trị viên đã xác minh hàng đổi được giao lúc ${formatDateTime(c.doiHangXacMinhLuc)}: ${str(c.doiHangXacMinhGhiChu)}${str(c.doiHangXacMinhUrl) ? ` (bằng chứng: ${str(c.doiHangXacMinhUrl)})` : ""}`
                : c.doiHangChuaNhanLuc
                  ? `\nNgười mua báo chưa nhận được hàng lúc ${formatDateTime(c.doiHangChuaNhanLuc)}: ${str(c.doiHangChuaNhanGhiChu)}`
                  : "\nChờ người mua xác nhận đã nhận hàng."}
          </p>
        </section>
      )}

      <section className="cx-card">
        <div className={`cx-callout ${guide.tone}`} role="status">
          <b>{guide.title}</b>
          <span>{guide.body}</span>
        </div>
        {!!c.lyDoTuChoi && (
          <p className="cx-quote">
            <small>Lý do từ chối</small>
            {str(c.lyDoTuChoi)}
          </p>
        )}

        {staff && status === "RESOLVING" && replaced && needsVerify && (
          <form noValidate onSubmit={submitVerify} className="cx-form">
            <h3>Xác minh việc giao hàng đổi</h3>
            {!!c.doiHangChuaNhanLuc && (
              <p className="cx-quote">
                <small>Người mua báo chưa nhận · {formatDateTime(c.doiHangChuaNhanLuc)}</small>
                {str(c.doiHangChuaNhanGhiChu)}
              </p>
            )}
            <div className={"cx-field" + (errors.verifyResult ? " invalid" : "")}>
              <div role="radiogroup" aria-label="Kết quả xác minh" className="cx-choices">
                {[
                  ["RECEIVED", "Đã giao, người mua đã nhận", "Cần bằng chứng. Hồ sơ được tính là đã nhận hàng."],
                  ["REDELIVER", "Chưa nhận được, giao lại", "Người bán phải giao lại hàng đổi."],
                  ["REFUND", "Không giao được, hoàn tiền", "Chuyển sang hoàn đủ tiền; hồ sơ trở thành khiếu nại có phí và điểm vi phạm."],
                ].map(([value, title, hint]) => (
                  <label className="cx-choice" key={value}>
                    <input
                      type="radio"
                      name="verifyResult"
                      value={value}
                      checked={verifyResult === value}
                      onChange={() => {
                        setVerifyResult(value);
                        clear("verifyResult");
                      }}
                    />
                    <span className="cx-choice-body">
                      <b>{title}</b>
                      <span>{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              {errors.verifyResult && (
                <p className="cx-error" role="alert">
                  {errors.verifyResult}
                </p>
              )}
            </div>
            <div className={"cx-field" + (errors.verifyNote ? " invalid" : "")}>
              <label className="cx-label" htmlFor="cx-verify-note">
                Căn cứ xác minh <small>(bắt buộc, hai bên đọc được)</small>
              </label>
              <textarea
                id="cx-verify-note"
                name="verifyNote"
                maxLength={500}
                aria-invalid={!!errors.verifyNote}
                onInput={() => clear("verifyNote")}
              />
              {errors.verifyNote && (
                <p className="cx-error" role="alert">
                  {errors.verifyNote}
                </p>
              )}
            </div>
            {verifyResult === "RECEIVED" && (
              <div className={"cx-field" + (errors.verifyProof ? " invalid" : "")}>
                <label className="cx-label" htmlFor="cx-verify-proof">
                  Bằng chứng đã nhận hàng <small>(bắt buộc)</small>
                </label>
                <input
                  id="cx-verify-proof"
                  type="file"
                  name="verifyProof"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={() => clear("verifyProof")}
                />
                {errors.verifyProof && (
                  <p className="cx-error" role="alert">
                    {errors.verifyProof}
                  </p>
                )}
              </div>
            )}
            <div className="cx-actions">
              <button className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Ghi nhận kết quả xác minh"}
              </button>
            </div>
          </form>
        )}

        {staff && goodsToInspect && (
          <form noValidate onSubmit={submitInspect} className="cx-form">
            <h3>Kiểm tra hàng trả về</h3>
            <p className="cx-help">
              Hàng trả về chưa được tính vào tồn kho. Chỉ hàng còn nguyên vẹn, còn hạn mới được bán lại; hạn sử dụng giữ theo lô gốc.
            </p>
            <div className={"cx-field" + (errors.result ? " invalid" : "")}>
              <label className="cx-label" htmlFor="cx-inspect">
                Kết quả kiểm tra <small>(bắt buộc)</small>
              </label>
              <select id="cx-inspect" name="result" defaultValue="" onChange={() => clear("result")}>
                <option value="">Chọn kết quả</option>
                <option value="RESELLABLE">Còn nguyên vẹn, bán lại được</option>
                <option value="NOT_RESELLABLE">Hỏng / mất niêm phong / không bán lại được</option>
              </select>
              {errors.result && (
                <p className="cx-error" role="alert">
                  {errors.result}
                </p>
              )}
            </div>
            <div className="cx-field">
              <label className="cx-label" htmlFor="cx-inspect-qty">
                Số lượng trả về <small>(để trống = toàn bộ sản phẩm trong đơn)</small>
              </label>
              <input id="cx-inspect-qty" type="number" name="quantity" min={1} step={1} />
            </div>
            <div className={"cx-field" + (errors.note ? " invalid" : "")}>
              <label className="cx-label" htmlFor="cx-inspect-note">
                Tình trạng hàng
              </label>
              <textarea id="cx-inspect-note" name="note" maxLength={500} onInput={() => clear("note")} />
              {errors.note && (
                <p className="cx-error" role="alert">
                  {errors.note}
                </p>
              )}
            </div>
            <div className="cx-actions">
              <button className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Ghi nhận kết quả kiểm tra"}
              </button>
            </div>
          </form>
        )}

        {staff && status === "RESOLVING" && replaced && !delivered && !tierOne && (
          <form noValidate onSubmit={submitReplacement} className="cx-form">
            <h3>Ghi lại việc giao sản phẩm thay thế</h3>
            <div className="cx-field">
              <label className="cx-label" htmlFor="cx-tracking">
                Mã vận đơn <small>(không bắt buộc)</small>
              </label>
              <input id="cx-tracking" name="tracking" maxLength={100} />
            </div>
            <div className={"cx-field" + (errors.expiry ? " invalid" : "")}>
              <label className="cx-label" htmlFor="cx-expiry">
                Hạn sử dụng của sản phẩm thay thế <small>(bắt buộc)</small>
              </label>
              <input id="cx-expiry" type="date" name="expiry" onInput={() => clear("expiry")} />
              {errors.expiry && (
                <p className="cx-error" role="alert">
                  {errors.expiry}
                </p>
              )}
            </div>
            <div className="cx-field">
              <label className="cx-label" htmlFor="cx-lot">
                Mã lô hàng đổi <small>(không bắt buộc)</small>
              </label>
              <input id="cx-lot" name="lot" maxLength={50} />
            </div>
            <div className={"cx-field" + (errors.note ? " invalid" : "")}>
              <label className="cx-label" htmlFor="cx-note">
                Ghi chú giao hàng <small>(bắt buộc)</small>
              </label>
              <textarea
                id="cx-note"
                name="note"
                maxLength={500}
                placeholder="Ví dụ: Đã giao 1 hộp sữa mới cho người mua ngày 20/10 qua shipper"
                aria-invalid={!!errors.note}
                onInput={() => clear("note")}
              />
              {errors.note && (
                <p className="cx-error" role="alert">
                  {errors.note}
                </p>
              )}
            </div>
            <div className="cx-actions">
              <button className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Xác nhận đã giao hàng đổi"}
              </button>
            </div>
          </form>
        )}

        {staff && options.length > 0 && (
          <form noValidate onSubmit={submitStatus} className="cx-form">
            <h3>
              {options.length === 1 && options[0] === "CLOSED"
                ? "Không thể hoàn tất?"
                : "Bạn muốn làm gì tiếp?"}
            </h3>
            <div className="cx-field">
              <div
                role="radiogroup"
                aria-label="Bước xử lý"
                className={"cx-choices" + (errors.next ? " invalid" : "")}
              >
                {options.map((value) => {
                  const info = stepInfo(status, value);
                  return (
                    <label className="cx-choice" key={value}>
                      <input
                        type="radio"
                        name="next"
                        value={value}
                        checked={next === value}
                        onChange={() => {
                          setNext(value);
                          clear("next");
                        }}
                      />
                      <span className="cx-choice-body">
                        <b>{info.title}</b>
                        <span>{info.hint}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {errors.next && (
                <p className="cx-error" role="alert">
                  {errors.next}
                </p>
              )}
            </div>

            {choosesPlan && (
              <div className="cx-field">
                <div className="cx-label">Cách giải quyết cho người mua</div>
                <div
                  role="radiogroup"
                  aria-label="Cách giải quyết"
                  className={"cx-choices" + (errors.resolution ? " invalid" : "")}
                >
                  {["REPLACE", "FULL_REFUND"].map((code) => (
                    <label className="cx-choice" key={code}>
                      <input
                        type="radio"
                        name="resolution"
                        value={code}
                        checked={resolution === code}
                        onChange={() => {
                          setResolution(code);
                          clear("resolution");
                        }}
                      />
                      <span className="cx-choice-body">
                        <b>
                          {resolutionInfo[code].title}
                          {str(c.nguoiBanDeNghi) === code && (
                            <em className="cx-suggest">Người bán đề nghị</em>
                          )}
                        </b>
                        <span>
                          {code === "FULL_REFUND" && itemValue > 0
                            ? `Hoàn đủ giá trị sản phẩm (${itemValue.toLocaleString("vi-VN")}đ).`
                            : resolutionInfo[code].hint}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                {errors.resolution && (
                  <p className="cx-error" role="alert">
                    {errors.resolution}
                  </p>
                )}
              </div>
            )}

            {next && (
              <div className={"cx-field" + (errors.reason ? " invalid" : "")}>
                <label className="cx-label" htmlFor="cx-reason">
                  Ghi chú cho người mua{" "}
                  <small>(bắt buộc, người mua sẽ đọc được)</small>
                </label>
                <textarea
                  id="cx-reason"
                  name="reason"
                  maxLength={500}
                  placeholder={
                    next === "REJECTED"
                      ? "Giải thích vì sao khiếu nại không được chấp nhận"
                      : next === "ACCEPTED"
                        ? "Nói rõ người mua sẽ được giải quyết thế nào"
                        : next === "NEEDS_EVIDENCE"
                          ? "Nói rõ cần người mua bổ sung gì"
                          : ""
                  }
                  aria-invalid={!!errors.reason}
                  onInput={() => clear("reason")}
                />
                {errors.reason && (
                  <p className="cx-error" role="alert">
                    {errors.reason}
                  </p>
                )}
              </div>
            )}
            <div className="cx-actions">
              <button className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "Xác nhận"}
              </button>
            </div>
          </form>
        )}
        {message && <p role="status" className="small">{message}</p>}
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
      </section>

      <section className="cx-card">
        <h3>Lịch sử xử lý</h3>
        <ul className="cx-timeline">
          {[...history].reverse().map((h) => (
            <li key={num(h.maLichSu)}>
              <strong>{label[str(h.trangThaiMoi)] || str(h.trangThaiMoi)}</strong>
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
    </div>
  );
}
