"use client";
import { Modal } from "../../components/ui/modal";
import { num, raw, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { buyerMayAskToCancel } from "./cancel-rules";

export function CancelOrderDialog() {
  const { pendingCancel, setPendingCancel, error, busy, changeOrder, orders, orderDetail } =
    useMarketplace();
  // The order the buyer is about to cancel, from whatever is on screen. Used only to word the dialog.
  const detail = orderDetail ? raw(orderDetail.order) : null;
  const target =
    orders.find((o) => num(o.maDonHang) === pendingCancel) ??
    (detail && num(detail.maDonHang) === pendingCancel ? detail : null);
  // Whether the pending payment is shared with other orders is not known on
  // this screen, so the wording stays conditional and payment-provider neutral.
  const awaitingPayment = str(target?.trangThaiDonHang) === "PENDING_PAYMENT";
  // The screen was refreshed after a refusal and the order can no longer be cancelled from here.
  const changed =
    target !== null && !buyerMayAskToCancel(str(target.trangThaiDonHang), str(target.trangThaiThanhToan));
  return (
    pendingCancel !== null && (
      <Modal title="Hủy đơn hàng?" onClose={() => setPendingCancel(null)}>
        {!changed && (
          <p>Đơn hàng sẽ bị hủy và số lượng đã giữ sẽ được trả lại cửa hàng.</p>
        )}
        {!changed && awaitingPayment && (
          <p>
            Đơn hàng này đang chờ thanh toán trực tuyến. Nếu đơn thuộc cùng một lần
            thanh toán với các đơn khác, toàn bộ các đơn chưa thanh toán trong
            lần thanh toán đó sẽ bị hủy.
          </p>
        )}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        <div className="toolbar">
          <button className="secondary" onClick={() => setPendingCancel(null)}>
            {changed ? "Đóng" : "Giữ đơn hàng"}
          </button>
          {!changed && (
            <button
              className="primary danger"
              disabled={busy}
              onClick={() => changeOrder(pendingCancel, "CANCELLED")}
            >
              Xác nhận hủy
            </button>
          )}
        </div>
      </Modal>
    )
  );
}
