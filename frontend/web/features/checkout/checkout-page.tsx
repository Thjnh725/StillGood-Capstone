"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Wallet,
  MapPin,
  Plus,
  ShieldCheck,
  Store as StoreIcon,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { CheckoutSkeleton } from "../../components/ui/skeleton";
import {
  list,
  money,
  num,
  raw,
  request,
  send,
  str,
  type Raw,
  apiTime,
} from "../../lib/api";
import { NearExpiryNotice } from "../../components/ui/near-expiry-notice";
import { StoreVoucher } from "./store-voucher";
import { NO_PROMO, PromoSection, type PromoResult } from "./promo-section";
import { useMarketplace } from "../shared/marketplace-provider";
import { useBuyerLocation } from "../stores/use-buyer-location";
import { useWalletBalance } from "../wallet/use-wallet-balance";
import { PickupSlotPicker } from "../cart/pickup-slot-picker";
import { useFulfillment } from './use-fulfillment';
import { FulfillmentOptions } from './fulfillment-options';
import { OnlinePaymentChoice } from './online-payment-choice';
import { checkoutBlockers } from './checkout-blockers';
import { AddressLocationRepair } from './address-location-repair';
import {
  coordinates,
  distanceKm,
} from "../stores/store-discovery";

export function CheckoutPage() {
  const {
    session,
    cartRows,
    cartState,
    refreshPrivate,
    perform,
    cartGroups,
    selectedLots,
    busy,
    error,
    checkout,
    delivery,
    addresses,
    deliveryMethods,
    setModal,
    cartTotal,
  } = useMarketplace();
  const { origin } = useBuyerLocation();
  const [chosenAddress, setChosenAddress] = useState("");
  // Falls back to the default address until the buyer picks another one.
  const defaultAddress =
    addresses.find((a) => a.macDinh === true) ?? addresses[0];
  const maDiaChi =
    chosenAddress ||
    (defaultAddress ? String(num(defaultAddress.maDiaChi)) : "");
  const selectedAddress = addresses.find(
    (a) => String(num(a.maDiaChi)) === maDiaChi,
  );
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [allowedPayments, setAllowedPayments] = useState<string[]>([
    "MOMO",
    "CASH",
  ]);
  const [paymentReason, setPaymentReason] = useState<string | null>(null);
  const [shippingFees, setShippingFees] = useState<Record<number, number>>({});
  const [feeError, setFeeError] = useState("");
  const [calculatingFee, setCalculatingFee] = useState(false);
  const [availableVouchers, setAvailableVouchers] = useState<Raw[]>([]);
  // Which selection the voucher list was loaded for: the list is still loading while it differs from the current one.
  const [availableFor, setAvailableFor] = useState("");
  const lotsKey = selectedLots.join(",");
  const vouchersLoading = !!selectedLots.length && availableFor !== lotsKey;
  // Each store has its own fulfilment method and voucher, so one order can be
  // delivered from one store and picked up at another.
  const [storeMethod, setStoreMethod] = useState<Record<number, string>>({});
  const [storeVouchers, setStoreVouchers] = useState<
    Record<number, { code: string; discount: number }>
  >({});
  // Voucher previews that are still being computed. While any is, the order total is not final, so ordering waits.
  const [pendingVouchers, setPendingVouchers] = useState<
    Record<string, boolean>
  >({});
  const setVoucherPending = useCallback((id: string, pending: boolean) => {
    setPendingVouchers((cur) =>
      !!cur[id] === pending ? cur : { ...cur, [id]: pending },
    );
  }, []);
  const voucherPending = Object.values(pendingVouchers).some(Boolean);
  // Marketplace-wide codes for the whole order: one free-shipping code and one goods discount (see promo-section).
  const [promo, setPromo] = useState<PromoResult>(NO_PROMO);
  const [storeNotes, setStoreNotes] = useState<Record<number, string>>({});
  const [editingAddress, setEditingAddress] = useState(false);
  // Each delivered store can use a different carrier/service.
  const [storeService, setStoreService] = useState<Record<number, string>>({});
  const [pickupChoices, setPickupChoices] = useState<Record<number, Raw>>({});
  const serviceOf = (storeId: number) => {
    const service = storeService[storeId] ?? "";
    return service;
  };
  const methodOf = (storeId: number) => storeMethod[storeId] ?? delivery;
  const setStoreVoucher = useCallback(
    (storeId: number, code: string, discount: number) => {
      setStoreVouchers((cur) =>
        cur[storeId]?.code === code && cur[storeId]?.discount === discount
          ? cur
          : { ...cur, [storeId]: { code, discount } },
      );
    },
    [],
  );

  const selectedGroups = cartGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((x) => selectedLots.includes(x.lotId)),
    }))
    .filter((group) => group.items.length);
  const fulfillment = useFulfillment(JSON.stringify({
    items: selectedGroups.flatMap(g => g.items.map(x => ({ maLo: x.lotId, soLuong: x.quantity }))),
    stores: selectedGroups.map(g => ({ maCuaHang: g.storeId, loaiNhanHang: methodOf(g.storeId),
      maDiaChi: maDiaChi ? Number(maDiaChi) : null, loaiDichVu: serviceOf(g.storeId) || null,
      pickupSlot: pickupChoices[g.storeId] ?? null, maKhuyenMai: storeVouchers[g.storeId]?.code || null })),
    maKhuyenMaiVanChuyen: promo.shipCode || null, maKhuyenMaiSan: promo.goodsCode || null,
  }), session?.role === 'Buyer' && selectedGroups.length > 0);
  const fulfillmentOptions = list(fulfillment.data?.options);
  // Cân nặng chưa khai báo (sản phẩm cũ) được giả định 500g để vẫn ước tính được phí.

  const shopVoucherDiscount = selectedGroups.reduce(
    (sum, g) => sum + (storeVouchers[g.storeId]?.discount ?? 0),
    0,
  );
  // Shop vouchers are funded by the shop, the platform voucher by the marketplace; the summary shows each.
  const voucherDiscount = shopVoucherDiscount + promo.goodsDiscount;
  const shopVoucherLines = selectedGroups
    .map((g) => ({
      storeId: g.storeId,
      name: g.storeName,
      code: storeVouchers[g.storeId]?.code ?? "",
      discount: storeVouchers[g.storeId]?.discount ?? 0,
    }))
    .filter((v) => v.code && v.discount > 0);
  const deliveryGroups = selectedGroups.filter(
    (g) => methodOf(g.storeId) === "DELIVERY",
  );
  const anyDelivery = deliveryGroups.length > 0;
  // What the server needs to quote the fee itself when it judges a free-shipping code.
  const deliveryInfo = deliveryGroups
    .filter((g) => serviceOf(g.storeId) && maDiaChi)
    .map((g) => ({
      maCuaHang: g.storeId,
      maDiaChi: Number(maDiaChi),
      loaiDichVu: serviceOf(g.storeId),
    }));
  const serviceSignature = deliveryGroups
    .map((g) => `${g.storeId}:${serviceOf(g.storeId)}`)
    .join(",");


  useEffect(() => {
    if (!selectedLots.length) return;
    let alive = true;
    send("/api/orders/payment-options", "POST", {
      loaiNhanHang: anyDelivery ? "DELIVERY" : "STORE_PICKUP",
      maLoList: selectedLots,
    })
      .then((v) => {
        if (!alive) return;
        const body = raw(v);
        const allowed = Array.isArray(body.choPhep)
          ? body.choPhep.map((x) => str(x))
          : [];
        setAllowedPayments(allowed.length ? allowed : ["MOMO", "CASH"]);
        setPaymentReason(body.lyDo ? str(body.lyDo) : null);
        setPaymentMethod((current) =>
          allowed.includes(current) ? current : (allowed[0] ?? "MOMO"),
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // selectedLots is a fresh array each render; key on its contents instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyDelivery, selectedLots.join(",")]);

  useEffect(() => {
    let alive = true;
    if (!fulfillment.data) { setCalculatingFee(fulfillment.loading); setFeeError(fulfillment.error || ''); return; }
    setCalculatingFee(true);
    const options = list(fulfillment.data.options);
    Promise.all(deliveryGroups.filter(g => serviceOf(g.storeId) && maDiaChi).map(async g => {
      const option = options.find(o => num(o.maCuaHang) === g.storeId && o.method === serviceOf(g.storeId));
      if (fulfillment.data?.mode === 'UNSUPPORTED') {
        // Preserve the old tariff path only; this default is not verified weight or safety evidence.
        const grams = g.items.reduce((sum, x) => sum + (x.weightGrams ?? 500) * x.quantity, 0);
        const quote = raw(await send('/api/shipping/calculate-fee', 'POST', { maCuaHang: g.storeId, maDiaChi: Number(maDiaChi), trongLuongGram: grams, loaiDichVu: serviceOf(g.storeId) }));
        return { storeId: g.storeId, fee: quote.phiVanChuyen, distance: quote.khoangCachKm, from: quote.duKienGiaoTu, to: quote.duKienGiaoDen };
      }
      const legacy = raw(raw(fulfillment.data?.legacyQuotes)[String(g.storeId)]);
      if (option?.enforced === false && legacy.phiVanChuyen != null)
        return { storeId: g.storeId, fee: legacy.phiVanChuyen, distance: legacy.khoangCachKm, from: legacy.duKienGiaoTu, to: legacy.duKienGiaoDen };
      return { storeId: g.storeId, fee: option?.fee, distance: option?.distanceKm, from: option?.etaFrom, to: option?.etaTo };
    })).then(quotes => {
      if (!alive) return;
      setShippingFees(Object.fromEntries(quotes.filter(q => q.fee != null).map(q => [q.storeId, num(q.fee)])));
      setFeeError('');
    }).catch(error => { if (alive) setFeeError(error instanceof Error ? error.message : 'Không tải được phí giao hàng.'); })
      .finally(() => { if (alive) setCalculatingFee(false); });
    return () => { alive = false; };
  // Selected payload already includes lots, quantities, address and service.
  }, [fulfillment.data, fulfillment.loading, fulfillment.error, serviceSignature]);

  useEffect(() => {
    if (!selectedLots.length) {
      setAvailableVouchers([]);
      return;
    }
    let alive = true;
    const qs = selectedLots.map((id) => `maLoList=${id}`).join("&");
    const forKey = selectedLots.join(",");
    request(`/api/vouchers/available?${qs}`)
      .then((v) => {
        if (alive) setAvailableVouchers(list(v));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setAvailableFor(forKey);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLots.join(",")]);

  const shippingTotal =
    anyDelivery && maDiaChi
      ? deliveryGroups.reduce(
          (sum, g) =>
            sum + (serviceOf(g.storeId) ? (shippingFees[g.storeId] ?? 0) : 0),
          0,
        )
      : 0;

  // What the buyer will be asked to pay, shown in the summary and compared with the StillGood wallet.
  const payable =
    cartTotal + shippingTotal - voucherDiscount - promo.shipDiscount;
  const { balance: walletBalance } = useWalletBalance(
    session?.role === "Buyer",
  );
  const walletAllowed = allowedPayments.includes("WALLET");
  const walletEnough =
    walletBalance != null && payable > 0 && walletBalance >= payable;
  // The wallet is chosen for the buyer only when it covers the whole order and they have not picked a method themselves.
  // Once they pick one, the wallet is never switched on behind their back; if the balance stops covering the order, the wallet is dropped.
  const [pickedByBuyer, setPickedByBuyer] = useState(false);
  const choosePayment = (method: string) => {
    setPickedByBuyer(true);
    setPaymentMethod(method);
  };
  const walletUsable = walletAllowed && walletEnough;
  const method =
    paymentMethod === "WALLET" && !walletUsable
      ? allowedPayments.includes("CASH")
        ? "CASH"
        : "MOMO"
      : !pickedByBuyer && walletUsable
        ? "WALLET"
        : paymentMethod;
  // One key per payment attempt: sending the same wallet payment again (double click, retry after a timeout) is answered
  // with the first result instead of charging twice. It changes whenever anything the payment depends on changes.
  const payKeySignature = `${selectedLots.join(",")}|${method}|${payable}|${maDiaChi}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const payKey = useMemo(() => newRequestKey(), [payKeySignature]);

  if (session && (cartState.token !== session.accessToken || cartState.loading))
    return <CheckoutSkeleton />;
  if (session && cartState.error)
    return (
      <Empty
        title="Không tải được giỏ hàng"
        detail="Kết nối máy chủ gặp lỗi. Vui lòng thử lại."
      >
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void perform(() => refreshPrivate())}
        >
          Thử lại
        </button>
      </Empty>
    );
  if (!cartRows.length)
    return (
      <Empty
        title="Giỏ hàng còn trống"
        detail="Khám phá những món đồ tốt với mức giá nhẹ hơn."
      >
        <Link href="/" className="primary">
          Khám phá ưu đãi <ArrowRight size={17} />
        </Link>
      </Empty>
    );

  // The API takes one note per order, so per-store notes are merged (prefixed with the store when several).
  const noteLines = selectedGroups
    .map((g) => ({
      name: g.storeName,
      text: (storeNotes[g.storeId] ?? "").trim(),
    }))
    .filter((n) => n.text);
  const combinedNote = (
    noteLines.length === 1 && selectedGroups.length === 1
      ? noteLines[0].text
      : noteLines.map((n) => `[${n.name}] ${n.text}`).join("\n")
  ).slice(0, 500);
  const itemCount = selectedGroups.reduce((n, g) => n + g.items.length, 0);
  const feeReady =
    anyDelivery &&
    !!maDiaChi &&
    deliveryGroups.some((g) => !!serviceOf(g.storeId));
  const blockedReasons = checkoutBlockers({
    groups: selectedGroups.map(g => ({ storeId: g.storeId, storeName: g.storeName,
      method: methodOf(g.storeId), service: serviceOf(g.storeId), pickupReady: !!pickupChoices[g.storeId] })),
    options: fulfillmentOptions, methods: deliveryMethods, hasAddress: !!maDiaChi,
    loading: fulfillment.loading, evaluated: !!fulfillment.data, evaluationError: fulfillment.error,
    unavailable: cartRows.some(x => selectedLots.includes(x.lotId) && !x.available),
    busy, voucherPending, calculatingFee,
  });

  return (
    <>
      <Link href="/gio-hang" className="text-button">
        <ArrowLeft size={16} /> Giỏ hàng
      </Link>
      <form className="checkout-sections co" onSubmit={checkout} onChangeCapture={(event) => {
        const form = new FormData(event.currentTarget);
        const next: Record<number, Raw> = {};
        for (const group of selectedGroups) {
          const slot = form.get(`khungGio-${group.storeId}`), day = form.get(`ngayNhan-${group.storeId}`);
          const changedDay = event.target instanceof HTMLInputElement && event.target.name === `ngayNhan-${group.storeId}`;
          if (slot && day && !changedDay) next[group.storeId] = { maCuaHang: group.storeId, maKhungGio: Number(slot), ngayNhan: String(day) };
        }
        setPickupChoices(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
      }}>
        <input type="hidden" name="xacNhanGiaoHang" value={str(fulfillment.data?.confirmation)} />
        {fulfillment.error && (
          <p
            className="warning"
            role="alert"
            style={{
              fontFamily: "var(--font-body), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
              fontSize: "14px",
              fontWeight: 500,
            }}
          >
            {fulfillment.error}
          </p>
        )}
        <section className="panel co-address">
          <div className="co-address-header">
            <h2 className="co-address-title">
              {anyDelivery ? <MapPin size={18} /> : <StoreIcon size={18} />}
              {anyDelivery
                ? "Địa chỉ nhận hàng"
                : "Thông tin nhận hàng tại cửa hàng"}
            </h2>
            {!anyDelivery && (
              <span className="co-address-badge co-badge-pickup">
                Nhận tại cửa hàng
              </span>
            )}
          </div>
          <div className="co-address-body">
            {!anyDelivery ? (
              <div className="co-pickup-overall-summary">
                <div className="co-pickup-stores-list">
                  {selectedGroups.map((group) => (
                    <div key={group.storeId} className="co-pickup-store-item">
                      <StoreIcon size={14} />
                      <strong>{group.storeName}:</strong>
                      <span>
                        {group.storeAddress || "Chưa cập nhật địa chỉ cửa hàng"}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="co-hint">
                  Chọn thời gian nhận cho từng cửa hàng ở phần sản phẩm bên
                  dưới.
                </p>
                <div className="co-address-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      setStoreMethod(
                        Object.fromEntries(
                          selectedGroups.map((group) => [
                            group.storeId,
                            "DELIVERY",
                          ]),
                        ),
                      )
                    }
                  >
                    <Truck size={14} /> Chuyển sang giao tận nơi
                  </button>
                </div>
              </div>
            ) : (
              <>
                {selectedAddress && !editingAddress ? (
                  <div className="co-address-summary">
                    <input type="hidden" name="maDiaChi" value={maDiaChi} />
                    <span className="co-address-name">
                      {str(selectedAddress.tenNguoiNhan)}
                      {selectedAddress.sdt
                        ? ` (${str(selectedAddress.sdt)})`
                        : ""}
                    </span>
                    <span className="co-address-text">
                      {str(selectedAddress.diaChi)}
                    </span>
                    {selectedAddress.macDinh === true && (
                      <span className="co-address-badge">Mặc định</span>
                    )}
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setEditingAddress(true)}
                    >
                      Thay đổi
                    </button>
                  </div>
                ) : (
                  <label className="field co-field co-field-wide">
                    Địa chỉ nhận
                    <select
                      name="maDiaChi"
                      required
                      value={maDiaChi}
                      onChange={(e) => {
                        setChosenAddress(e.target.value);
                        if (e.target.value) setEditingAddress(false);
                      }}
                    >
                      <option value="">
                        {addresses.length
                          ? "Chọn địa chỉ"
                          : "Chưa có địa chỉ nào — vui lòng thêm địa chỉ"}
                      </option>
                      {addresses.map((a) => (
                        <option key={num(a.maDiaChi)} value={num(a.maDiaChi)}>
                          {str(a.tenNguoiNhan)}
                          {a.sdt ? ` · ${str(a.sdt)}` : ""} · {str(a.diaChi)}
                          {a.macDinh === true ? " · Mặc định" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {selectedAddress && <AddressLocationRepair key={maDiaChi} address={selectedAddress} onSaved={refreshPrivate} />}
                <button
                  className="text-button"
                  type="button"
                  disabled={session?.role !== "Buyer"}
                  onClick={() => setModal("address")}
                >
                  Thêm địa chỉ <Plus size={14} />
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setStoreMethod(
                      Object.fromEntries(
                        selectedGroups.map((group) => [
                          group.storeId,
                          "STORE_PICKUP",
                        ]),
                      ),
                    )
                  }
                >
                  <StoreIcon size={14} /> Nhận tất cả tại cửa hàng
                </button>
              </>
            )}
          </div>
        </section>

        <section className="panel co-products">
          <div className="co-table-head">
            <h2>Sản phẩm</h2>
            <span>Đơn giá</span>
            <span>Số lượng</span>
            <span>Thành tiền</span>
          </div>
          {selectedGroups.map((group) => {
            const subtotal = group.items.reduce(
              (sum, x) => sum + x.price * x.quantity,
              0,
            );
            const method = methodOf(group.storeId);
            const fee =
              method === "DELIVERY" && !!maDiaChi && !!serviceOf(group.storeId)
                ? (shippingFees[group.storeId] ?? 0)
                : 0;
            const storeDiscount = storeVouchers[group.storeId]?.discount ?? 0;
            const storeShipCover =
              fee > 0 ? (promo.shipByStore[group.storeId] ?? 0) : 0;
            const storeDeadlines = group.items
              .filter((x) => x.pickupDeadline)
              .map((x) => apiTime(x.pickupDeadline))
              .filter((t) => !Number.isNaN(t));
            return (
              <div className="co-store" key={group.storeId}>
                <div className="co-store-heading">
                  <StoreIcon size={15} />
                  <span>{group.storeName}</span>
                  {group.storeAddress && (
                    <span className="co-store-address">
                      <MapPin size={12} /> {group.storeAddress}
                    </span>
                  )}
                </div>
                {group.items.map((x) => (
                  <div className="co-line" key={x.lotId}>
                    <Link
                      href={`/san-pham/${x.productId}`}
                      className="co-line-product"
                    >
                      <Photo src={x.image} alt={x.name} />
                      <div className="co-line-info">
                        <h3>{x.name}</h3>
                        <p>Lô #{x.lotId}</p>
                        <NearExpiryNotice expiry={x.expiry} />
                      </div>
                    </Link>
                    <div className="co-line-price">
                      <span>{money(x.price)}</span>
                      {x.discount > 0 && <s>{money(x.originalPrice)}</s>}
                    </div>
                    <span className="co-line-qty">{x.quantity}</span>
                    <span className="co-line-subtotal">
                      {money(x.price * x.quantity)}
                    </span>
                  </div>
                ))}
                <div className="co-store-foot">
                  <StoreVoucher
                    storeId={group.storeId}
                    lines={group.items.map((x) => ({
                      lotId: x.lotId,
                      quantity: x.quantity,
                    }))}
                    onPending={setVoucherPending}
                    available={availableVouchers.filter(
                      (v) =>
                        v.phamVi === "CUA_HANG" &&
                        num(v.maCuaHang) === group.storeId,
                    )}
                    onChange={setStoreVoucher}
                  />
                  <label className="co-note">
                    Lời nhắn
                    <textarea
                      maxLength={200}
                      rows={2}
                      value={storeNotes[group.storeId] ?? ""}
                      onChange={(e) =>
                        setStoreNotes((n) => ({
                          ...n,
                          [group.storeId]: e.target.value,
                        }))
                      }
                      placeholder="Lưu ý cho cửa hàng…"
                    />
                  </label>
                  <div className="co-store-ship">
                    <input
                      type="hidden"
                      name={`loaiNhanHang-${group.storeId}`}
                      value={method}
                    />
                    <h4 className="co-ship-title">
                      <Truck size={14} /> Phương thức nhận hàng
                    </h4>
                    <div
                      className="co-method-toggle"
                      role="radiogroup"
                      aria-label={`Cách nhận hàng — ${group.storeName}`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={method === "DELIVERY"}
                        className={method === "DELIVERY" ? "selected" : ""}
                        onClick={() =>
                          setStoreMethod((m) => ({
                            ...m,
                            [group.storeId]: "DELIVERY",
                          }))
                        }
                      >
                        <Truck size={14} /> Giao tận nơi
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={method === "STORE_PICKUP"}
                        className={method === "STORE_PICKUP" ? "selected" : ""}
                        onClick={() =>
                          setStoreMethod((m) => ({
                            ...m,
                            [group.storeId]: "STORE_PICKUP",
                          }))
                        }
                      >
                        <StoreIcon size={14} /> Nhận tại cửa hàng
                      </button>
                    </div>
                    {method === "STORE_PICKUP" ? (
                      <>
                        <p className="co-ship-text">
                          <MapPin size={13} />{" "}
                          {group.storeAddress || "Chưa cập nhật địa chỉ"}
                        </p>
                        <PickupSlotPicker
                          storeId={group.storeId}
                          expiryMs={Math.min(...group.items.map(x => x.expiry ? apiTime(x.expiry) : Infinity))}
                          deadlineMs={
                            storeDeadlines.length
                              ? Math.min(...storeDeadlines)
                              : undefined
                          }
                        />
                      </>
                    ) : (
                      <>
                        <input type="hidden" name={`loaiDichVu-${group.storeId}`} value={serviceOf(group.storeId)} />
                        {!maDiaChi && <p className="co-ship-text">Chọn địa chỉ nhận hàng ở phần trên.</p>}
                        {fulfillment.loading && <p className="co-ship-text" role="status">Đang cập nhật phương thức giao hàng…</p>}
                        {feeError && <p className="co-ship-text" role="alert">{feeError}</p>}
                        {storeShipCover > 0 && (
                          <p className="co-ship-text co-ship-row co-ship-cover">
                            <span>
                              Giảm phí vận chuyển (mã {promo.shipCode})
                            </span>
                            <span>-{money(storeShipCover)}</span>
                          </p>
                        )}
                      </>
                    )}
                    <FulfillmentOptions
                      mode={method}
                      options={fulfillmentOptions.filter(o => num(o.maCuaHang) === group.storeId)}
                      selected={method === 'STORE_PICKUP' ? 'STORE_PICKUP' : serviceOf(group.storeId)}
                      onSelect={(choice) => {
                        if (choice === 'STORE_PICKUP') {
                          setStoreMethod(m => ({ ...m, [group.storeId]: 'STORE_PICKUP' }));
                          return;
                        }
                        const option = fulfillmentOptions.find(o => num(o.maCuaHang) === group.storeId && o.method === choice);
                        if (!option || (option.enforced !== false && option.canSelect !== true)) return;
                        setStoreMethod(m => ({ ...m, [group.storeId]: 'DELIVERY' }));
                        setStoreService(m => ({ ...m, [group.storeId]: choice }));
                      }}
                    />
                  </div>
                  <div className="co-store-total">
                    <span>Tổng số tiền ({group.items.length} sản phẩm):</span>
                    <strong>
                      {money(subtotal + fee - storeDiscount - storeShipCover)}
                    </strong>
                  </div>
                </div>
              </div>
            );
          })}
        </section>

        <PromoSection
          lines={selectedGroups.flatMap((g) =>
            g.items.map((x) => ({ lotId: x.lotId, quantity: x.quantity })),
          )}
          onPending={setVoucherPending}
          storeCodes={selectedGroups.map((g) => ({
            maCuaHang: g.storeId,
            ma: storeVouchers[g.storeId]?.code ?? "",
          }))}
          delivery={deliveryInfo}
          available={availableVouchers.filter((v) => v.phamVi === "SAN")}
          loading={vouchersLoading}
          goodsSubtotal={cartTotal}
          onChange={setPromo}
        />

        <section className="panel checkout-section">
          <h2>Thanh toán</h2>
          <div className="payment-option-group checkout-payment-options">
            <button
              type="button"
              className={`payment-option${method === "CASH" ? " selected" : ""}`}
              disabled={!allowedPayments.includes("CASH")}
              aria-pressed={method === "CASH"}
              onClick={() => choosePayment("CASH")}
            >
              <Banknote size={22} aria-hidden="true" />
              <span className="payment-option-copy">Tiền mặt khi nhận hàng<small>Thanh toán khi nhận sản phẩm</small></span>
              <span className="payment-option-indicator" aria-hidden="true" />
            </button>
            <OnlinePaymentChoice allowed={allowedPayments} selected={method} onSelect={choosePayment} />
            {session?.role === "Buyer" && (
              <button
                type="button"
                className={`payment-option wallet-option${method === "WALLET" ? " selected" : ""}`}
                disabled={!walletAllowed || !walletEnough}
                aria-pressed={method === "WALLET"}
                onClick={() => choosePayment("WALLET")}
              >
                <Wallet size={22} aria-hidden="true" />
                <span className="payment-option-copy">Ví StillGood
                <small>
                  {walletBalance == null
                    ? "Đang tải số dư…"
                    : `Số dư: ${money(walletBalance)}`}
                </small>
                </span>
                <span className="payment-option-indicator" aria-hidden="true" />
              </button>
            )}
          </div>
          <input type="hidden" name="phuongThucThanhToan" value={method} />
          <input type="hidden" name="maYeuCauThanhToan" value={payKey} />
          {paymentReason && <p className="small">{paymentReason}</p>}
          <input type="hidden" name="ghiChu" value={combinedNote} />
        </section>

        <section className="panel co-payment">
          <div className="co-summary">
            <div className="co-summary-line">
              <span>Tiền hàng ({itemCount} sản phẩm)</span>
              <span>{money(cartTotal)}</span>
            </div>
            {shopVoucherLines.map((v) => (
              <div
                className="co-summary-line co-summary-discount"
                key={v.storeId}
              >
                <span>Voucher cửa hàng</span>
                <span>-{money(v.discount)}</span>
              </div>
            ))}
            {promo.goodsDiscount > 0 && (
              <div className="co-summary-line co-summary-discount">
                <span>Voucher sàn</span>
                <span>-{money(promo.goodsDiscount)}</span>
              </div>
            )}
            {feeReady && (
              <div className="co-summary-line">
                <span>Phí vận chuyển</span>
                <span>{calculatingFee ? "…" : money(shippingTotal)}</span>
              </div>
            )}
            {promo.shipDiscount > 0 && (
              <div className="co-summary-line co-summary-discount">
                <span>Miễn phí vận chuyển</span>
                <span>-{money(promo.shipDiscount)}</span>
              </div>
            )}
            <div className="co-summary-line co-summary-total">
              <span>Tổng thanh toán</span>
              <strong>{money(payable)}</strong>
            </div>
          </div>

          {error && (
            <p
              className="warning"
              role="alert"
              style={{
                fontFamily: "var(--font-body), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                fontSize: "14px",
                fontWeight: 500,
              }}
            >
              {error}
            </p>
          )}
          <div className="co-submit">
            {blockedReasons.length > 0 && <ul id="checkout-blockers" className="small" role="status">
              {blockedReasons.map(reason => <li key={reason}>{reason}</li>)}
            </ul>}
            <p className="small">
              <ShieldCheck size={14} />
              Giá cuối cùng được xác nhận khi tạo đơn.
            </p>
            <button
              className="primary"
              disabled={blockedReasons.length > 0}
              aria-describedby={blockedReasons.length ? 'checkout-blockers' : undefined}
            >
              {busy ? "Đang xử lý…" : "Đặt hàng"}
              <ArrowRight size={17} />
            </button>
          </div>
        </section>
      </form>
    </>
  );
}

/** A fresh random key for one payment attempt (letters, digits, "-" and "_", as the API expects). */
function newRequestKey() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
