"use client";
import type { Dispatch, SetStateAction } from "react";
import { type Raw, raw, request, send, str } from "../../lib/api";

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
      await send(`/api/orders/${id}/status`, "PATCH", { trangThai: status });
      setPendingCancel(null);
      setOrderDetail(raw(await request(`/api/orders/${id}`)));
      await refreshPrivate();
      setNotice("Đã cập nhật đơn hàng.");
    });
  }
  async function confirmPickup(id: number, maXacNhan: string) {
    await perform(async () => {
      await send(`/api/orders/${id}/pickup-confirm`, "POST", { maXacNhan });
      setOrderDetail(raw(await request(`/api/orders/${id}`)));
      await refreshPrivate();
      setNotice("Đã đối soát mã và hoàn tất đơn hàng.");
    });
  }
  async function retryMomoPayment(orderId: number) {
    await perform(async () => {
      const order = raw(raw(await request(`/api/orders/${orderId}`)).order);
      const groupId = str(order.maNhomDonHang);
      const payment = raw(
        await send("/api/payments/momo", "POST", { maNhomDonHang: groupId }),
      );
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
      setOrderDetail(raw(await request(`/api/orders/${orderId}`)));
      setNotice("Đã tạo vận đơn và báo cho đơn vị vận chuyển.");
    });
  }
  return {
    viewOrder,
    changeOrder,
    confirmPickup,
    createShipment,
    retryMomoPayment,
  };
}
