"use client";
import type { useRouter } from "next/navigation";
import type { Dispatch, SetStateAction } from "react";
import { type FormEvent } from "react";
import {
  cart,
  ApiError,
  type CartLine,
  type Product,
  raw,
  request,
  send,
  type Session,
  str,
} from "../../lib/api";
import { data } from "../../lib/form-data";

type Dependencies = {
  session: Session | null;
  setAuth: (mode: "login" | "register" | null) => void;
  seller: boolean;
  setError: Dispatch<SetStateAction<string>>;
  perform: (fn: () => Promise<void>) => Promise<void>;
  enrich: (p: Product) => Promise<Product>;
  cartRows: CartLine[];
  setCartRows: Dispatch<SetStateAction<CartLine[]>>;
  setDeselectedLots: Dispatch<SetStateAction<number[]>>;
  selectedLots: number[];
  setNotice: Dispatch<SetStateAction<string>>;
  refreshPrivate: (requestedSellerPage?: number) => Promise<void>;
  router: ReturnType<typeof useRouter>;
};
export function useCartActions({
  session,
  setAuth,
  seller,
  setError,
  perform,
  enrich,
  cartRows,
  setCartRows,
  setDeselectedLots,
  selectedLots,
  setNotice,
  refreshPrivate,
  router,
}: Dependencies) {
  async function add(
    p: Product,
    lotId?: number,
    qty = 1,
    options: { silent?: boolean; buyNow?: boolean } = {},
  ): Promise<boolean> {
    if (!session) {
      setAuth("login");
      return false;
    }
    if (seller) {
      setError("Vui lòng đăng nhập tài khoản người mua để mua hàng.");
      return false;
    }
    let added = false;
    await perform(async () => {
      const p2 = await enrich(p);
      const lot = p2.lots.find((x) => x.id === (lotId || p2.lots[0]?.id));
      if (!lot) throw new Error("Sản phẩm chưa có lô hàng còn bán được.");
      const existing = cartRows.find((x) => x.lotId === lot.id);
      await send("/api/cart/items", "PUT", {
        maLo: lot.id,
        soLuong: options.buyNow ? qty : (existing?.quantity || 0) + qty,
      });
      const nextCart = cart(await request("/api/cart"));
      if (options.buyNow) {
        if (!nextCart.some((line) => line.lotId === lot.id && line.available))
          throw new Error("Sản phẩm vừa chọn hiện không thể thanh toán. Vui lòng thử lại.");
        // Buy only this lot; unrelated old/unavailable cart items must not block checkout.
        setDeselectedLots(nextCart.filter((line) => line.lotId !== lot.id).map((line) => line.lotId));
      }
      setCartRows(nextCart);
      added = true;
      if (!options.silent) setNotice("Đã thêm sản phẩm vào giỏ hàng.");
    });
    return added;
  }
  async function changeCart(line: CartLine, delta: number) {
    const next = line.quantity + delta;
    await perform(async () => {
      if (next <= 0)
        await request(`/api/cart/items/${line.lotId}`, { method: "DELETE" });
      else
        await send("/api/cart/items", "PUT", {
          maLo: line.lotId,
          soLuong: next,
        });
      setCartRows(cart(await request("/api/cart")));
    });
  }
  async function removeSelected() {
    if (!selectedLots.length) return;
    await perform(async () => {
      for (const lotId of selectedLots)
        await request(`/api/cart/items/${lotId}`, { method: "DELETE" });
      setCartRows(cart(await request("/api/cart")));
    });
  }
  async function checkout(e: FormEvent<HTMLFormElement>) {
    const f = data(e);
    await perform(async () => {
      const selected = cartRows.filter((x) => selectedLots.includes(x.lotId));
      if (!selected.length)
        throw new Error("Vui lòng chọn ít nhất một sản phẩm để đặt hàng.");
      if (selected.some((x) => !x.available))
        throw new Error(
          "Vui lòng kiểm tra lại các sản phẩm đã chọn trong giỏ.",
        );
      const storeIds = Array.from(new Set(selected.map((x) => x.storeId)));
      // Each store carries its own fulfilment method and voucher.
      const stores = storeIds.map((storeId) => {
        const pickup = f[`loaiNhanHang-${storeId}`] === "STORE_PICKUP";
        const loaiDichVu = f[`loaiDichVu-${storeId}`];
        if (!pickup && !["EXPRESS", "STANDARD"].includes(loaiDichVu))
          throw new Error("Vui lòng chọn phương thức giao hàng.");
        if (!pickup && !f.maDiaChi) throw new Error("Vui lòng chọn địa chỉ nhận hàng.");
        const maKhungGio = f[`khungGio-${storeId}`];
        const ngayNhan = f[`ngayNhan-${storeId}`];
        if (pickup && (!maKhungGio || !ngayNhan))
          throw new Error("Chọn ngày và khung giờ nhận hàng cho từng cửa hàng nhận tại quầy.");
        return {
          maCuaHang: storeId,
          loaiNhanHang: pickup ? "STORE_PICKUP" : "DELIVERY",
          maDiaChi: pickup ? null : Number(f.maDiaChi),
          loaiDichVu: pickup ? null : loaiDichVu,
          pickupSlot: pickup ? { maCuaHang: storeId, maKhungGio: Number(maKhungGio), ngayNhan } : null,
          maKhuyenMai: f[`maKhuyenMai-${storeId}`] || null,
        };
      });
      const phuongThucThanhToan =
        f.phuongThucThanhToan === "PAYOS" ? "PAYOS" : f.phuongThucThanhToan === "MOMO" ? "MOMO" : f.phuongThucThanhToan === "WALLET" ? "WALLET" : "CASH";
      const result = raw(
        await send("/api/orders/checkout", "POST", {
          stores,
          ghiChu: f.ghiChu,
          phuongThucThanhToan,
          maKhuyenMaiSan: f.maKhuyenMaiSan || null,
          maKhuyenMaiVanChuyen: f.maKhuyenMaiVanChuyen || null,
          maYeuCauThanhToan: f.maYeuCauThanhToan || null,
          maLoList: selected.map((x) => x.lotId),
          xacNhanGiaoHang: f.xacNhanGiaoHang || null,
        }).catch((error) => {
          if (error instanceof ApiError && error.code?.startsWith('FULFILLMENT_'))
            window.dispatchEvent(new Event('stillgood:fulfillment-updated'));
          throw error;
        }),
      );
      if (!["MOMO", "PAYOS"].includes(phuongThucThanhToan)) {
        setNotice(
          phuongThucThanhToan === "WALLET"
            ? "Đã thanh toán bằng Ví StillGood. Cửa hàng sẽ xác nhận đơn của bạn."
            : "Đặt hàng thành công. Cửa hàng sẽ xác nhận đơn của bạn.",
        );
        router.push("/don-hang");
      }
      if (["MOMO", "PAYOS"].includes(phuongThucThanhToan)) {
        const payment = raw(
          await send(phuongThucThanhToan === "PAYOS" ? "/api/payments/payos" : "/api/payments/momo", "POST", {
            maNhomDonHang: result.maNhomDonHang,
          }),
        );
        if (str(payment.status) === "PAID") {
          router.push("/don-hang");
          return;
        }
        const payUrl = str(payment.payUrl);
        if (!payUrl) throw new Error("Không lấy được liên kết thanh toán MoMo.");
        window.location.href = payUrl;
        return;
      }
      await refreshPrivate();
    });
  }
  return { add, changeCart, removeSelected, checkout };
}
