import { label, num, str, uploadImage, type Raw } from "../../lib/api";
import { validateEvidence } from "./evidence-validation";

export const reviewTags: Record<string, string> = {
  CHAT_LUONG: "Chất lượng sản phẩm",
  DONG_GOI: "Đóng gói",
  VAN_CHUYEN: "Vận chuyển",
};
export const complaintTypes: Record<string, string> = {
  DAMAGED: "Sản phẩm hư hỏng",
  WRONG_ITEM: "Giao sai sản phẩm",
  MISSING_ITEM: "Thiếu sản phẩm",
  EXPIRY_MISMATCH: "Hạn sử dụng không đúng",
  DELIVERY: "Vấn đề khi giao hàng",
  OTHER: "Vấn đề khác",
};
export const resolutions: Record<string, string> = {
  REPLACE: "Đổi trả",
  PARTIAL_REFUND: "Hoàn tiền một phần", // no longer offered; kept so older complaints still read correctly
  FULL_REFUND: "Hoàn tiền",
  REJECT: "Từ chối",
};
// Steps staff can take from each status (mirrors FeedbackRules.Next on the API; the seller's own
// steps — replying, accepting the result, appealing — are separate actions, not entries here).
export const complaintNext: Record<string, string[]> = {
  SUBMITTED: ["AWAITING_SELLER", "NEEDS_EVIDENCE", "REJECTED"],
  AWAITING_SELLER: ["IN_REVIEW"],
  NEEDS_EVIDENCE: ["IN_REVIEW", "CLOSED"],
  IN_REVIEW: ["AWAITING_SELLER", "ACCEPTED", "REJECTED", "NEEDS_EVIDENCE"],
  ACCEPTED: ["RESOLVING"],
  APPEALED: ["ACCEPTED", "REJECTED"],
  RESOLVING: ["RESOLVED", "CLOSED"],
  RESOLVED: ["CLOSED"],
  REJECTED: ["CLOSED"],
};
// A request starts as tier 1 (an exchange/refund request between buyer and seller) and becomes tier 2 (a complaint an admin
// decides) when the seller refuses, stays silent, or fails to deliver. Rows from before the two tiers are tier 2.
export const isTierOne = (c: Raw) => num(c.tang) === 1;
export const kindLabel = (c: Raw) =>
  c.laNgoaiLe === true ? "Báo cáo vấn đề đặc biệt" : isTierOne(c) ? "Yêu cầu đổi/hoàn" : "Khiếu nại";
export const escalationReasons: Record<string, string> = {
  SELLER_DISAGREE: "Người bán không đồng ý",
  SELLER_TIMEOUT: "Người bán không phản hồi trong 24 giờ",
  REPLACEMENT_OVERDUE: "Người bán không giao hàng đổi đúng hạn",
  REPLACEMENT_NOT_DELIVERED: "Hàng đổi không giao được",
  REPLACEMENT_UNAVAILABLE: "Cửa hàng không có hàng thay thế",
};
// How long the buyer has to file, by the shelf life the goods had when received. The server decides (ComplaintPolicy); this
// only shows what it said. Shown beside each product line of an order.
export const bandLabels: Record<string, string> = {
  UNDER_7: "Còn hạn dưới 7 ngày khi nhận",
  FROM_7_TO_15: "Còn hạn từ 7 đến 15 ngày khi nhận",
  OVER_15: "Còn hạn trên 15 ngày khi nhận",
};
// What a buyer can report after the ordinary window, or about a problem the countdown does not cover. An admin always decides.
export const exceptionReasons: Record<string, { title: string; hint: string }> = {
  HIDDEN_DEFECT: { title: "Lỗi ẩn", hint: "Chỉ phát hiện sau khi mở bao bì hoặc sử dụng đúng hướng dẫn" },
  EXPIRY_MISMATCH: { title: "Hạn sử dụng thực tế sai", hint: "Khác với thông tin đã công bố hoặc cam kết" },
  FOOD_SAFETY: { title: "Dấu hiệu mất an toàn thực phẩm", hint: "Mùi lạ, nấm mốc, biến chất, côn trùng…" },
  EXPIRED_AT_DELIVERY: { title: "Đã hết hạn sử dụng khi giao", hint: "Sản phẩm quá hạn ngay lúc nhận" },
  LEGAL: { title: "Trường hợp pháp luật yêu cầu", hint: "Các trường hợp tiếp nhận theo quy định pháp luật" },
};
// "Còn X giờ Y phút" for goods with under 7 days left, "Còn X ngày Y giờ" otherwise; null once the window is over.
// nowMs must be the server's time (see useServerClock), never just the browser clock.
export function claimTag(claim: Raw, nowMs: number): string | null {
  const deadline = parseUtc(claim.deadline)?.getTime();
  if (deadline == null || !claim.canFile) return null;
  const left = deadline - nowMs;
  if (left <= 0) return null;
  const hour = 3_600_000;
  if (str(claim.band) === "UNDER_7") {
    const hours = Math.floor(left / hour);
    const minutes = Math.floor((left % hour) / 60_000);
    return `Còn ${hours} giờ ${minutes} phút để gửi khiếu nại`;
  }
  const days = Math.floor(left / (24 * hour));
  const hours = Math.floor((left % (24 * hour)) / hour);
  return `Còn ${days} ngày ${hours} giờ để gửi khiếu nại`;
}
// Short-dated goods can only be refunded, so the button says so.
export const claimButtonLabel = (claim: Raw) =>
  str(claim.band) === "UNDER_7" ? "Yêu cầu hoàn tiền" : "Yêu cầu đổi trả/hoàn tiền";
// Where a refund stands. A complaint refund now goes into the buyer's StillGood wallet ("WALLET", four steps); the older
// bank-transfer flow ("BANK", six steps) only remains for refunds opened before wallets existed.
// hasBank is unknown (undefined) for the seller, who never sees bank details.
export const walletRefundSteps = [
  "Chờ admin xét duyệt",
  "Đã chấp nhận hoàn tiền",
  "Chờ hoàn tiền vào ví",
  "Đã hoàn tiền vào Ví StillGood",
];
export const refundSteps = [
  "Chờ admin xét duyệt",
  "Đã chấp nhận hoàn tiền",
  "Chờ khách cung cấp thông tin ngân hàng",
  "Chờ admin chuyển khoản",
  "Đã hoàn tiền",
  "Từ chối hoàn tiền",
];
export function refundStep(c: Raw, hasBank?: boolean, mode: "BANK" | "WALLET" = "BANK"): number | null {
  if (str(c.phuongAnXuLy) !== "FULL_REFUND" && str(c.phuongAnMongMuon) !== "FULL_REFUND") return null;
  const status = str(c.trangThai);
  if (status === "REJECTED") return 5;
  if (str(c.lyDoDong) === "WITHDRAWN") return null;
  if (["SUBMITTED", "AWAITING_SELLER", "IN_REVIEW", "NEEDS_EVIDENCE"].includes(status)) return 0;
  if (str(c.phuongAnXuLy) !== "FULL_REFUND") return 0;
  if (mode === "WALLET") return ["RESOLVED", "CLOSED"].includes(status) ? 3 : status === "RESOLVING" ? 2 : 1;
  if (["RESOLVED", "CLOSED"].includes(status)) return 4;
  if (hasBank === undefined) return 1;
  return hasBank ? 3 : 2;
}
// A replacement counts as received only when the buyer confirmed it or an admin verified it. Never because time passed.
export const replacementSettled = (c: Raw) => !!c.doiHangNhanLuc || !!c.doiHangXacMinhLuc;
// The buyer reported it missing, or nobody confirmed it in time: an admin has to verify it.
export const replacementNeedsVerify = (c: Raw) =>
  str(c.trangThai) === "RESOLVING" &&
  str(c.phuongAnXuLy) === "REPLACE" &&
  !!c.doiHangGiaoLuc &&
  !replacementSettled(c) &&
  (!!c.doiHangChuaNhanLuc || !!c.doiHangQuaHanLuc);
// Wording of a step depends on where it starts: after an appeal, "accepted" means the result stands, unless the buyer appealed a rejection.
export function stepLabel(from: string, to: string, byBuyer = false) {
  if (from === "APPEALED" && byBuyer && to === "ACCEPTED")
    return "Chấp nhận khiếu nại (đảo ngược quyết định từ chối)";
  if (from === "APPEALED" && byBuyer && to === "REJECTED")
    return "Giữ nguyên quyết định từ chối";
  if (from === "APPEALED" && to === "ACCEPTED")
    return "Giữ nguyên kết quả (bác kháng nghị)";
  if (from === "APPEALED" && to === "REJECTED")
    return "Bác khiếu nại (kháng nghị thành công)";
  if (to === "AWAITING_SELLER") return "Chuyển cho người bán phản hồi";
  if (from === "RESOLVING" && to === "CLOSED")
    return "Đóng khiếu nại (không thể hoàn tất)";
  return label[to] || to;
}
// The API sends UTC datetimes without a zone suffix; read as-is the browser would treat them as local time.
export function parseUtc(value: unknown): Date | null {
  const text = str(value);
  if (!text) return null;
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : text + "Z");
  return Number.isNaN(date.getTime()) ? null : date;
}
export function formatDateTime(value: unknown) {
  const date = parseUtc(value);
  return date ? date.toLocaleString("vi-VN") : "";
}
// Who did what in the history list.
export function actorName(h: Raw) {
  switch (str(h.nguoiThucHienLoai)) {
    case "STAFF":
      // Some accounts are already named "Quản trị viên …"; do not say it twice.
      return str(h.nguoiThucHien)
        ? str(h.nguoiThucHien).startsWith("Quản trị viên")
          ? str(h.nguoiThucHien)
          : `Quản trị viên ${str(h.nguoiThucHien)}`
        : "Quản trị viên";
    case "BUYER":
      return "Người mua";
    case "SELLER":
      return "Người bán";
    case "SYSTEM":
      return "Hệ thống";
    default:
      return "";
  }
}
// A short "what needs doing" note for a complaint row, specific to who is looking; null when there is nothing to do.
export function complaintHint(c: Raw, role: string, now = Date.now()) {
  const status = str(c.trangThai);
  const before = (value: unknown) => {
    const date = parseUtc(value);
    return !!date && now <= date.getTime();
  };
  const past = (value: unknown) => {
    const date = parseUtc(value);
    return !!date && now > date.getTime();
  };
  const tierOne = isTierOne(c);
  const replacing = status === "RESOLVING" && str(c.phuongAnXuLy) === "REPLACE";
  if (role === "Buyer") {
    if (status === "NEEDS_EVIDENCE") return "Cần bạn bổ sung bằng chứng";
    if (tierOne && replacing && !!c.doiHangKhongCoLuc && !c.doiHangGiaoLuc) return "Cần bạn chọn hoàn tiền hoặc nhờ quản trị viên";
    if (replacing && !!c.doiHangGiaoLuc && !replacementSettled(c))
      return c.doiHangChuaNhanLuc
        ? "Quản trị viên đang xác minh hàng đổi"
        : "Cần bạn xác nhận đã nhận hàng đổi";
    if (status === "REJECTED" && c.nguoiMuaKhangNghi !== true && before(c.hanXemXetLaiNguoiMua))
      return "Bạn có thể yêu cầu xem xét lại";
  }
  if (role === "Seller") {
    if (status === "AWAITING_SELLER" && (!c.hanPhanHoiNguoiBan || before(c.hanPhanHoiNguoiBan)))
      return tierOne ? "Cần bạn phản hồi yêu cầu" : "Cần bạn phản hồi";
    if (tierOne && replacing && !c.doiHangGiaoLuc)
      return c.doiHangKhongCoLuc ? "Chờ người mua chọn hoàn tiền" : "Cần bạn giao hàng đổi";
    if (str(c.phuongAnXuLy) === "REPLACE" && str(c.hangTraTrangThai) === "AWAITING_INSPECTION") return "Cần kiểm tra hàng trả về";
    if (replacing && !!c.doiHangChuaNhanLuc && !replacementSettled(c))
      return "Người mua báo chưa nhận hàng đổi";
    if (
      status === "ACCEPTED" &&
      c.daKhangNghi !== true &&
      !c.nguoiBanChapNhanLuc &&
      before(c.hanKhangNghi)
    )
      return "Bạn có thể kháng nghị";
  }
  if (["Staff", "Admin"].includes(role)) {
    if (status === "SUBMITTED" && c.laNgoaiLe === true)
      return past(c.hanTiepNhan) ? "Báo cáo đặc biệt, quá hạn tiếp nhận" : "Báo cáo vấn đề đặc biệt cần xem xét";
    if (status === "SUBMITTED" && past(c.hanTiepNhan)) return "Quá hạn tiếp nhận";
    if (status === "APPEALED")
      return str(c.khangNghiBoi) === "BUYER"
        ? "Cần xem xét lại: người mua không đồng ý bị từ chối"
        : "Cần xem xét kháng nghị";
    if (status === "IN_REVIEW" && str(c.lenTangLyDo))
      return `Cần phân xử: ${escalationReasons[str(c.lenTangLyDo)] ?? "đã chuyển từ yêu cầu đổi/hoàn"}`;
    if (status === "IN_REVIEW" && str(c.nguoiBanQuanDiem) === "DISAGREE")
      return "Cần phân xử: người bán không đồng ý";
    if (status === "IN_REVIEW" && str(c.nguoiBanQuanDiem) === "AGREE")
      return "Người bán đồng ý, có thể chấp nhận";
    if (status === "AWAITING_SELLER" && past(c.hanPhanHoiNguoiBan))
      return "Người bán đã quá hạn phản hồi";
    if (replacementNeedsVerify(c)) return "Cần xác minh giao hàng đổi";
    if (status === "RESOLVING" && str(c.phuongAnXuLy) === "FULL_REFUND")
      return "Cần chuyển tiền hoàn";
  }
  return null;
}
export async function uploadEvidence(form: FormData, container: "review-images" | "complaint-images" = "complaint-images") {
  const files = form
    .getAll("images")
    .filter((f): f is File => f instanceof File && f.size > 0);
  validateEvidence(files);
  const urls: string[] = [];
  for (const file of files) urls.push(await uploadImage(file, container));
  return urls;
}
export function isVideoUrl(url: string) {
  return /\.(mp4|webm)(\?.*)?$/i.test(url);
}

// Stages shown in the progress bar. A tier-1 request has fewer: nothing waits for an admin.
export const stageLabels = [
  "Đã gửi",
  "Người bán phản hồi",
  "Xác minh",
  "Kết quả",
  "Giải quyết",
  "Hoàn tất",
];
export const tierOneStageLabels = ["Đã gửi", "Người bán phản hồi", "Đổi/hoàn", "Hoàn tất"];
export function stagesFor(c: Raw): { labels: string[]; index: number } {
  const status = str(c.trangThai);
  if (isTierOne(c))
    return {
      labels: tierOneStageLabels,
      index: status === "AWAITING_SELLER" ? 1 : status === "RESOLVING" ? 2 : 3,
    };
  return { labels: stageLabels, index: stageIndex(status) };
}
export function stageIndex(status: string) {
  switch (status) {
    case "SUBMITTED":
      return 0;
    case "AWAITING_SELLER":
      return 1;
    case "IN_REVIEW":
    case "NEEDS_EVIDENCE":
      return 2;
    case "ACCEPTED":
    case "APPEALED":
    case "REJECTED":
      return 3;
    case "RESOLVING":
      return 4;
    default:
      return 5;
  }
}
export function timeAgo(value: unknown, now = Date.now()) {
  const date = parseUtc(value);
  if (!date) return "";
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000));
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}

// Plain-language wording of each step staff can take: a short title and what it means for the people involved.
export function stepInfo(from: string, to: string, byBuyer = false): { title: string; hint: string } {
  if (from === "APPEALED" && byBuyer && to === "ACCEPTED")
    return { title: "Chấp nhận khiếu nại", hint: "Đảo ngược quyết định từ chối. Bạn chọn cách giải quyết bên dưới; người bán vẫn được kháng nghị một lần." };
  if (from === "APPEALED" && byBuyer && to === "REJECTED")
    return { title: "Giữ nguyên quyết định từ chối", hint: "Người mua đã dùng quyền xem xét lại nên đây là kết quả cuối." };
  if (from === "APPEALED" && to === "ACCEPTED")
    return { title: "Giữ nguyên kết quả", hint: "Bác kháng nghị: khiếu nại vẫn được chấp nhận." };
  if (from === "APPEALED" && to === "REJECTED")
    return { title: "Từ chối khiếu nại", hint: "Kháng nghị của người bán thành công." };
  switch (to) {
    case "AWAITING_SELLER":
      return { title: "Hỏi ý kiến người bán", hint: "Người bán có 24 giờ để đồng ý hoặc phản đối." };
    case "NEEDS_EVIDENCE":
      return { title: "Hỏi thêm người mua", hint: "Yêu cầu người mua bổ sung ảnh/video (hạn 4 ngày)." };
    case "IN_REVIEW":
      return from === "AWAITING_SELLER"
        ? { title: "Người bán quá hạn, tiếp tục xử lý", hint: "Người bán không phản hồi kịp. Bạn quyết định theo thông tin của người mua." }
        : { title: "Không chờ thêm, tiếp tục xử lý", hint: "Bỏ qua việc chờ người mua bổ sung và quyết định luôn." };
    case "ACCEPTED":
      return { title: "Chấp nhận khiếu nại", hint: "Người mua đúng. Bạn chọn cách giải quyết ở bên dưới." };
    case "REJECTED":
      return { title: "Từ chối khiếu nại", hint: "Người mua không có cơ sở. Ghi rõ lý do để họ hiểu." };
    case "RESOLVING":
      return { title: "Bắt đầu giải quyết", hint: "Bắt đầu đổi hàng hoặc hoàn tiền cho người mua." };
    case "RESOLVED":
      return { title: "Đã giải quyết xong", hint: "Đổi hàng hoặc hoàn tiền đã hoàn tất." };
    case "CLOSED":
      return from === "RESOLVING"
        ? { title: "Đóng khiếu nại", hint: "Chỉ dùng khi không thể hoàn tất (ví dụ không đổi được hàng, hoàn tiền thất bại)." }
        : { title: "Đóng khiếu nại", hint: "Kết thúc, không còn việc cần làm." };
    default:
      return { title: label[to] || to, hint: "" };
  }
}
// How an accepted complaint is settled for the buyer. "Partial" exists for when only part of the goods is at fault.
export const resolutionInfo: Record<string, { title: string; hint: string }> = {
  REPLACE: { title: "Đổi trả", hint: "Cửa hàng giao lại sản phẩm khác. Không hoàn tiền." },
  FULL_REFUND: { title: "Hoàn tiền", hint: "Hoàn đủ giá trị sản phẩm." },
};
