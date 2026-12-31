"use client";
import { Modal } from "../../components/ui/modal";
import { useMarketplace } from "../shared/marketplace-provider";

export function CancelOrderDialog() {
  const { pendingCancel, setPendingCancel, error, busy, changeOrder } =
    useMarketplace();
  return (
    pendingCancel !== null && (
      <Modal title="Hủy đơn hàng?" onClose={() => setPendingCancel(null)}>
        <p>Đơn hàng sẽ bị hủy và số lượng đã giữ sẽ được trả lại cửa hàng.</p>
        {error && <p className="warning">{error}</p>}
        <div className="toolbar">
          <button className="secondary" onClick={() => setPendingCancel(null)}>
            Giữ đơn hàng
          </button>
          <button
            className="primary danger"
            disabled={busy}
            onClick={() => changeOrder(pendingCancel, "CANCELLED")}
          >
            Xác nhận hủy
          </button>
        </div>
      </Modal>
    )
  );
}
