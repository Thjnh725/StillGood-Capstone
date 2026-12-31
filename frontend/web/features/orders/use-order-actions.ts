"use client";
import type { Dispatch, SetStateAction } from "react";
import { ApiError, type Raw, raw, request, send, str } from "../../lib/api";
import { buyerMayAskToCancel } from "./cancel-rules";

type Dependencies = {
  perform: (fn: () => Promise<void>) => Promise<void>;
  setOrderDetail: Dispatch<SetStateAction<Raw | null>>;
  setPendingCancel: Dispatch<SetStateAction<number | null>>;
  refreshPrivate: (requestedSellerPage?: number) => Promise<void>;
  setNotice: Dispatch<SetStateAction<string>>;
};
export function useOrderActions({
  perform,
  setOrderDetail,
  setPendingCancel,
  refreshPrivate,
  setNotice,
}: Dependencies) {
  async function viewOrder(id: number) {
    await perform(async () =>
      setOrderDetail(raw(await request(`/api/orders/${id}`))),
    );
  }
  async function changeOrder(id: number, status: string) {
    await perform(async () => {
      try {
        await send(`/api/orders/${id}/status`, "PATCH", { trangThai: status });
      } catch (e) {
        // Refused: the order may have changed under the open dialog (for example it was paid meanwhile). Show what it is
        // now, and say so in plain Vietnamese instead of the server's technical text. The server stays the authority.
        const fresh = await request(`/api/orders/${id}`).then(raw, () => null);
        if (fresh) {
          setOrderDetail(fresh);
          await refreshPrivate().catch(() => undefined);
          const current = raw(fresh.order);
          if (
            status === "CANCELLED" &&
            e instanceof ApiError &&
            e.status === 409 &&
            !buyerMayAskToCancel(str(current.trangThaiDonHang), str(current.trangThaiThanhToan))
          )
            throw new Error(
              "Đơn hàng vừa thay đổi (có thể đã được thanh toán hoặc đã bị hủy) nên không thể hủy theo cách này. Bạn xem trạng thái mới của đơn; nếu đã thanh toán, vui lòng liên hệ hỗ trợ để được hoàn tiền.",
            );
        }
        throw e;
      }
      setPendingCancel(null);
      setNotice("Đã cập nhật đơn hàng.");
      setOrderDetail(raw(await request(`/api/orders/${id}`)));
      await refreshPrivate();
    });
  }
  async function confirmPickup(id: number, maXacNhan: string) {
    await perform(async () => {
      await send(`/api/orders/${id}/pickup-confirm`, "POST", { maXacNhan });
      setNotice("Đã đối soát mã và hoàn tất đơn hàng.");
      setOrderDetail(raw(await request(`/api/orders/${id}`)));
      await refreshPrivate();
    });
  }
  async function retryMomoPayment(orderId: number) {
    await perform(async () => {
      const detail = raw(await request(`/api/orders/${orderId}`));
      const payos = Array.isArray(detail.history) && detail.history.some((h) => str(raw(h).ghiChu) === "PAYOS checkout");
      const order = raw(detail.order);
      const groupId = str(order.maNhomDonHang);
      const payment = raw(
        await send(payos ? "/api/payments/payos" : "/api/payments/momo", "POST", { maNhomDonHang: groupId }),
      );
      if (str(payment.status) === "PAID") {
        setOrderDetail(raw(await request(`/api/orders/${orderId}`)));
        return;
      }
      const payUrl = str(payment.payUrl);
      if (!payUrl) throw new Error("Không lấy được liên kết thanh toán MoMo.");
      window.location.href = payUrl;
    });
  }
  async function createShipment(
    orderId: number,
    payload: {
      trongLuongGram: number;
      chieuDaiCm?: number;
      chieuRongCm?: number;
      chieuCaoCm?: number;
      maDVVC: number;
    },
  ) {
    await perform(async () => {
      await send("/api/shipping/shipments", "POST", {
        maDonHang: orderId,
        ...payload,
      });
      setNotice("Đã tạo vận đơn và báo cho đơn vị vận chuyển.");
      setOrderDetail(raw(await request(`/api/orders/${orderId}`)));
    });
  }
  async function simulateMockPayment(orderId: number, action: "DEMO_SUCCESS" | "DEMO_CANCELLED" | "DEMO_FAILED" = "DEMO_SUCCESS") {
    await perform(async () => {
      const detail = raw(await request(`/api/orders/${orderId}`));
      const order = raw(detail.order);
      const groupId = str(order.maNhomDonHang);
      const res = raw(
        await send("/api/payments/mock-simulate", "POST", { maNhomDonHang: groupId, action }),
      );
      setNotice(str(res.message) || "Đã xử lý thanh toán mô phỏng.");
      setOrderDetail(raw(await request(`/api/orders/${orderId}`)));
      await refreshPrivate();
    });
  }
  return {
    viewOrder,
    changeOrder,
    confirmPickup,
    createShipment,
    retryMomoPayment,
    simulateMockPayment,
  };
}
