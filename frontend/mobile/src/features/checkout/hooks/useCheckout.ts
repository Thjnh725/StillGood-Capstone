import { AppState } from 'react-native';
import { apiTime } from '@/shared/utils/datetime';
import { pickupDateOptions, currentPickupSlots, loadPickupSlots } from '../pickup-options';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSessionStore } from '@/core/auth/sessionStore';
import { secureStorage } from '@/core/storage/secureStorage';
import { useAddresses } from '@/features/addresses/hooks/useAddresses';
import type { Address } from '@/features/addresses/types/address';
import { useCart } from '@/features/cart/hooks/useCart';
import { groupByStore, payableTotal } from '@/features/cart/mappers/cartMappers';

import {
  calculateShippingFee,
  evaluateFulfillment,
  getAvailableVouchers,
  getBuyerWallet,
  getCheckoutStatus,
  getPaymentOptions,
  getPickupSlots,
  previewVoucherStack,
  submitCheckout,
} from '../api/checkoutApi';
import type {
  AvailableVoucher,
  CheckoutRecoveryInfo,
  CheckoutRequest,
  CheckoutResponse,
  CheckoutStoreChoice,
  DeliveryService,
  FulfillmentMethod,
  PaymentMethod,
  PersistedCheckoutIntent,
  PickupSlotItem,
  ShippingFeeQuote,
  VoucherStackPreviewResponse,
} from '../types/checkout';

const PENDING_INTENT_KEY = 'stillgood.checkout.pending_intent.v2';

export function useCheckout() {
  const qc = useQueryClient();
  const session = useSessionStore((s) => s.session);
  const cartQuery = useCart();
  const addressesQuery = useAddresses();
  const [recoveryInfo, setRecoveryInfo] = useState<CheckoutRecoveryInfo>({ status: 'IDLE' });

  // Active items in cart that are available for purchase
  const activeLines = useMemo(
    () => (cartQuery.data?.lines ?? []).filter((l) => l.available),
    [cartQuery.data?.lines],
  );

  const activeLotIds = useMemo(() => activeLines.map((l) => l.lotId), [activeLines]);
  const storeGroups = useMemo(() => groupByStore(activeLines), [activeLines]);

  // Address selection: default address first
  const addresses = useMemo(() => addressesQuery.data ?? [], [addressesQuery.data]);
  const defaultAddress = useMemo(
    () => addresses.find((a) => a.isDefault) ?? addresses[0] ?? null,
    [addresses],
  );
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null);

  const selectedAddress: Address | null = useMemo(() => {
    if (selectedAddressId != null) {
      return addresses.find((a) => a.id === selectedAddressId) ?? defaultAddress;
    }
    return defaultAddress;
  }, [addresses, selectedAddressId, defaultAddress]);

  // Per-store state
  const [storeFulfillment, setStoreFulfillment] = useState<Record<number, FulfillmentMethod>>({});
  const [storeService, setStoreService] = useState<Record<number, DeliveryService>>({});
  const [pickupNow, setPickupNow] = useState(Date.now);
  const dateOptions = useMemo(() => pickupDateOptions(pickupNow), [pickupNow]);
  const today = dateOptions[0].value;
  useEffect(() => {
    const midnight = Date.parse(`${dateOptions[1].value}T00:00:00+07:00`);
    const timer = setTimeout(() => {
      setPickupNow(Date.now());
      void qc.invalidateQueries({ queryKey: ['checkout', 'pickup-slots'] });
      void qc.invalidateQueries({ queryKey: ['checkout', 'fulfillment'] });
    }, Math.max(1, midnight - Date.now()));
    return () => clearTimeout(timer);
  }, [today, qc]);
  useEffect(() => {
    const refresh = () => {
      setPickupNow(Date.now());
      void qc.invalidateQueries({ queryKey: ['checkout', 'pickup-slots'] });
      void qc.invalidateQueries({ queryKey: ['checkout', 'fulfillment'] });
    };
    const timer = setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 30_000);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [qc]);
  const [storeDate, setStoreDate] = useState<Record<number, string>>({});
  const [storeSlotId, setStoreSlotId] = useState<Record<number, number | null>>({});
  const [slotDay, setSlotDay] = useState(today);
  // Reset before committing a render across the VN day boundary, not in an effect.
  if (slotDay !== today) {
    setSlotDay(today);
    setStoreSlotId({});
  }
  const [storeVoucherCode, setStoreVoucherCode] = useState<Record<number, string>>({});
  const [storeNote, setStoreNote] = useState<Record<number, string>>({});

  // Global / platform voucher codes
  const [platformVoucherCode, setPlatformVoucherCode] = useState('');
  const [shippingVoucherCode, setShippingVoucherCode] = useState('');

  // Payment method selection
  const [userPaymentMethod, setUserPaymentMethod] = useState<PaymentMethod>('CASH');

  // Helpers for reading per-store values
  const getFulfillment = useCallback(
    (storeId: number): FulfillmentMethod => storeFulfillment[storeId] ?? 'DELIVERY',
    [storeFulfillment],
  );
  const getService = useCallback(
    (storeId: number): DeliveryService => storeService[storeId] ?? 'STANDARD',
    [storeService],
  );
  const getDate = useCallback(
    (storeId: number): string => dateOptions.some((d) => d.value === storeDate[storeId]) ? storeDate[storeId]! : today,
    [storeDate, dateOptions, today],
  );
  const getSlotId = useCallback(
    (storeId: number): number | null => storeSlotId[storeId] ?? null,
    [storeSlotId],
  );
  useEffect(() => {
    const boundary = Date.parse(`${today}T18:00:00+07:00`);
    if (boundary <= Date.now()) return;
    const timer = setTimeout(() => {
      setPickupNow(Date.now());
      void qc.invalidateQueries({ queryKey: ['checkout', 'fulfillment'] });
    }, boundary - Date.now() + 1);
    return () => clearTimeout(timer);
  }, [today, qc]);
  const evaluationPayload = {
    items: activeLines.map(l => ({ maLo: l.lotId, soLuong: l.quantity })),
    stores: storeGroups.map(g => ({ maCuaHang: g.storeId, loaiNhanHang: getFulfillment(g.storeId),
      maDiaChi: selectedAddress?.id ?? null, loaiDichVu: getService(g.storeId),
      pickupSlot: getSlotId(g.storeId) ? { maCuaHang: g.storeId, maKhungGio: getSlotId(g.storeId), ngayNhan: getDate(g.storeId) } : null,
      maKhuyenMai: storeVoucherCode[g.storeId]?.trim() || null })),
    maKhuyenMaiVanChuyen: shippingVoucherCode.trim() || null,
    maKhuyenMaiSan: platformVoucherCode.trim() || null,
  };
  const evaluationQuery = useQuery({
    queryKey: ['checkout', 'fulfillment', JSON.stringify(evaluationPayload), pickupNow],
    queryFn: ({ signal }) => evaluateFulfillment(evaluationPayload, signal),
    enabled: activeLines.length > 0,
    staleTime: 0,
  });

  // Setters
  const setFulfillmentForStore = useCallback((storeId: number, val: FulfillmentMethod) => {
    setStoreFulfillment((prev) => ({ ...prev, [storeId]: val }));
  }, []);
  const setServiceForStore = useCallback((storeId: number, val: DeliveryService) => {
    setStoreService((prev) => ({ ...prev, [storeId]: val }));
  }, []);
  const setDateForStore = useCallback((storeId: number, date: string) => {
    setStoreDate((prev) => ({ ...prev, [storeId]: date }));
    setStoreSlotId((prev) => ({ ...prev, [storeId]: null }));
  }, []);
  const setSlotIdForStore = useCallback((storeId: number, slotId: number) => {
    setStoreSlotId((prev) => ({ ...prev, [storeId]: slotId }));
  }, []);
  const setVoucherCodeForStore = useCallback((storeId: number, code: string) => {
    setStoreVoucherCode((prev) => ({ ...prev, [storeId]: code }));
  }, []);
  const setNoteForStore = useCallback((storeId: number, note: string) => {
    setStoreNote((prev) => ({ ...prev, [storeId]: note }));
  }, []);

  const anyDelivery = useMemo(
    () => storeGroups.some((g) => getFulfillment(g.storeId) === 'DELIVERY'),
    [storeGroups, getFulfillment],
  );

  // 1. Payment Options Query
  const paymentOptionsQuery = useQuery({
    queryKey: ['checkout', 'payment-options', anyDelivery, activeLotIds],
    queryFn: ({ signal }) =>
      getPaymentOptions(anyDelivery ? 'DELIVERY' : 'STORE_PICKUP', activeLotIds, signal),
    enabled: activeLotIds.length > 0,
  });

  const allowedPayments: PaymentMethod[] = useMemo(
    () => paymentOptionsQuery.data?.choPhep ?? ['MOMO', 'WALLET', 'CASH'],
    [paymentOptionsQuery.data?.choPhep],
  );
  const paymentReason = paymentOptionsQuery.data?.lyDo ?? null;

  // Effective payment method derived safely without setState in effect
  const paymentMethod: PaymentMethod = useMemo(() => {
    if (allowedPayments.includes(userPaymentMethod)) {
      return userPaymentMethod;
    }
    return allowedPayments[0] ?? 'MOMO';
  }, [allowedPayments, userPaymentMethod]);

  // 2. Buyer Wallet Query
  const walletQuery = useQuery({
    queryKey: ['checkout', 'buyer-wallet'],
    queryFn: ({ signal }) => getBuyerWallet(signal),
  });

  // 3. Available Vouchers Query
  const availableVouchersQuery = useQuery({
    queryKey: ['checkout', 'available-vouchers', activeLotIds],
    queryFn: ({ signal }) => getAvailableVouchers(activeLotIds, signal),
    enabled: activeLotIds.length > 0,
  });

  const availableVouchers = useMemo(() => availableVouchersQuery.data ?? [], [availableVouchersQuery.data]);
  const availablePlatformVouchers = useMemo(
    () => availableVouchers.filter((v) => v.phamVi === 'SAN' && v.loaiUuDai === 'GIAM_GIA'),
    [availableVouchers],
  );
  const availableShippingVouchers = useMemo(
    () => availableVouchers.filter((v) => v.phamVi === 'SAN' && v.loaiUuDai === 'FREESHIP'),
    [availableVouchers],
  );
  const getStoreAvailableVouchers = useCallback(
    (storeId: number): AvailableVoucher[] =>
      availableVouchers.filter((v) => v.phamVi === 'CUA_HANG' && v.maCuaHang === storeId),
    [availableVouchers],
  );

  // 4. Pickup Slots Query
  const pickupStores = useMemo(
    () => storeGroups.filter((g) => getFulfillment(g.storeId) === 'STORE_PICKUP'),
    [storeGroups, getFulfillment],
  );

  const pickupStoresKey = useMemo(
    () => pickupStores.map((g) => `${g.storeId}:${getDate(g.storeId)}`).join(','),
    [pickupStores, getDate],
  );

  const pickupSlotsQuery = useQuery({
    queryKey: ['checkout', 'pickup-slots', pickupStoresKey],
    queryFn: ({ signal }) => loadPickupSlots(pickupStores, getDate,
      (storeId, day) => getPickupSlots(storeId, day, signal)),
    enabled: pickupStores.length > 0,
  });

  const pickupErrors = pickupSlotsQuery.data?.errors ?? {};
  const pickupSlotsData = useMemo(() => Object.fromEntries(pickupStores.map((g) =>
    [g.storeId, currentPickupSlots(pickupSlotsQuery.data?.slots[g.storeId] ?? [], getDate(g.storeId), pickupNow,
      Math.min(...g.lines.map(line => line.pickupDeadline ? apiTime(line.pickupDeadline) : Infinity)),
      Math.min(...g.lines.map(line => apiTime(line.expiry))))])),
    [pickupStores, pickupSlotsQuery.data, getDate, pickupNow]);
  // Discard only a selection invalidated by the loaded slot list.
  // The guarded adjustment avoids committing an obsolete choice first.
  if (!pickupSlotsQuery.isFetching && pickupSlotsQuery.data) {
    const invalidStores = pickupStores.filter(g => storeSlotId[g.storeId]
      && !(pickupSlotsData[g.storeId] ?? []).some(s => s.maKhungGio === storeSlotId[g.storeId]));
    if (invalidStores.length) {
      const next = { ...storeSlotId };
      for (const g of invalidStores) next[g.storeId] = null;
      setStoreSlotId(next);
    }
  }
  const pickupLoading = useMemo(() => {
    const loadingMap: Record<number, boolean> = {};
    for (const g of pickupStores) {
      loadingMap[g.storeId] = pickupSlotsQuery.isFetching;
    }
    return loadingMap;
  }, [pickupStores, pickupSlotsQuery.isFetching]);

  // 5. Individual Store Shipping Fee Quotes Query
  const deliveryStores = useMemo(
    () => storeGroups.filter((g) => getFulfillment(g.storeId) === 'DELIVERY'),
    [storeGroups, getFulfillment],
  );

  const deliveryKey = useMemo(
    () => deliveryStores.map((g) => `${g.storeId}:${getService(g.storeId)}`).join(','),
    [deliveryStores, getService],
  );

  const legacyQuotesQuery = useQuery({
    queryKey: ['checkout', 'legacy-quotes', JSON.stringify(evaluationPayload), pickupNow],
    enabled: evaluationQuery.data?.mode === 'UNSUPPORTED' && deliveryStores.length > 0 && !!selectedAddress,
    queryFn: async ({ signal }) => Object.fromEntries(await Promise.all(deliveryStores.map(async g => [g.storeId,
      await calculateShippingFee({ maCuaHang: g.storeId, maDiaChi: selectedAddress!.id,
        trongLuongGram: g.lines.reduce((sum, x) => sum + (x.weightGrams ?? 500) * x.quantity, 0),
        loaiDichVu: getService(g.storeId), signal })] as const))),
  });

  const shippingData = useMemo(() => {
    const quotes: Record<number, ShippingFeeQuote> = {};
    const errors: Record<number, string> = {};
    for (const g of deliveryStores) {
      const option = evaluationQuery.data?.options.find(o => o.maCuaHang === g.storeId && o.method === getService(g.storeId));
      const legacy = evaluationQuery.data?.mode === 'UNSUPPORTED' ? legacyQuotesQuery.data?.[g.storeId]
        : option?.enforced === false ? evaluationQuery.data?.legacyQuotes?.[String(g.storeId)] : undefined;
      if (legacy) quotes[g.storeId] = legacy;
      else if (option && option.fee != null && option.distanceKm != null && option.etaFrom && option.etaTo) {
        quotes[g.storeId] = { phiVanChuyen: option.fee, khoangCachKm: option.distanceKm,
          loaiDichVu: getService(g.storeId), duKienGiaoTu: option.etaFrom, duKienGiaoDen: option.etaTo };
      }
      if (legacyQuotesQuery.error) errors[g.storeId] = legacyQuotesQuery.error.message;
      if (evaluationQuery.error) errors[g.storeId] = evaluationQuery.error.message;
    }
    return { quotes, errors };
  }, [evaluationQuery.data, evaluationQuery.error, deliveryKey, getService, deliveryStores, legacyQuotesQuery.data, legacyQuotesQuery.error]);
  const shippingQuotes = shippingData.quotes;
  const shippingErrors = shippingData.errors;
  const shippingLoading = Object.fromEntries(deliveryStores.map(g => [g.storeId, evaluationQuery.isFetching || (evaluationQuery.data?.mode === 'UNSUPPORTED' && legacyQuotesQuery.isFetching)]));

  // 6. Voucher Stack Preview Query
  const storesSignature = useMemo(
    () => storeGroups.map((g) => `${g.storeId}:${storeVoucherCode[g.storeId] ?? ''}`).join(','),
    [storeGroups, storeVoucherCode],
  );

  const stackPreviewQuery = useQuery({
    queryKey: [
      'checkout',
      'voucher-stack',
      activeLotIds,
      storesSignature,
      deliveryKey,
      selectedAddress?.id,
      platformVoucherCode,
      shippingVoucherCode,
    ],
    queryFn: async ({ signal }) => {
      const storesPayload = storeGroups.map((g) => ({
        maCuaHang: g.storeId,
        ma: (storeVoucherCode[g.storeId] ?? '').trim() || null,
      }));

      const deliveryPayload = selectedAddress
        ? deliveryStores.map((g) => ({
            maCuaHang: g.storeId,
            maDiaChi: selectedAddress.id,
            loaiDichVu: getService(g.storeId),
          }))
        : [];

      return previewVoucherStack(
        {
          maLoList: activeLotIds,
          stores: storesPayload,
          maKhuyenMaiSan: platformVoucherCode.trim() || null,
          delivery: deliveryPayload,
          maKhuyenMaiVanChuyen: shippingVoucherCode.trim() || null,
        },
        signal,
      );
    },
    enabled: activeLotIds.length > 0,
  });

  const stackPreview: VoucherStackPreviewResponse | null = stackPreviewQuery.data ?? null;

  // Financial calculations
  const itemsTotal = payableTotal(activeLines);

  const shippingTotal = useMemo(() => {
    if (!anyDelivery || !selectedAddress) return 0;
    if (stackPreview?.phiVanChuyen) {
      return Object.values(stackPreview.phiVanChuyen).reduce((sum, v) => sum + v, 0);
    }
    return deliveryStores.reduce(
      (sum, g) => sum + (shippingQuotes[g.storeId]?.phiVanChuyen ?? 0),
      0,
    );
  }, [anyDelivery, selectedAddress, stackPreview, deliveryStores, shippingQuotes]);

  const sellerDiscount = useMemo(() => {
    if (stackPreview) return stackPreview.tongGiamNguoiBan;
    return 0;
  }, [stackPreview]);

  const platformDiscount = useMemo(() => {
    if (stackPreview) return stackPreview.tongGiamSan;
    return 0;
  }, [stackPreview]);

  const freeshipDiscount = useMemo(() => {
    if (stackPreview?.giamPhiVanChuyen) {
      return Object.values(stackPreview.giamPhiVanChuyen).reduce((sum, v) => sum + v, 0);
    }
    return stackPreview?.vanChuyen?.soTienGiam ?? 0;
  }, [stackPreview]);

  const totalDiscount = sellerDiscount + platformDiscount + freeshipDiscount;
  const finalTotal = Math.max(0, itemsTotal + shippingTotal - totalDiscount);

  // Idempotency key management: stable across retries of the same order attempt,
  // but automatically invalidated if ANY checkout parameter changes (lots, address, vouchers, fulfillment, payment).
  const idempotencyKeyRef = useRef<string | null>(null);
  const checkoutPayloadSignature = useMemo(() => {
    const items = activeLines
      .map((l) => ({ lotId: l.lotId, quantity: l.quantity }))
      .sort((a, b) => a.lotId - b.lotId);

    return JSON.stringify({
      items,
      addressId: selectedAddress?.id ?? null,
      paymentMethod,
      platformVoucher: platformVoucherCode,
      shippingVoucher: shippingVoucherCode,
      storeVouchers: storeVoucherCode,
      storeFulfillment,
      storeService,
      storeSlotId,
      storeNote,
    });
  }, [
    activeLines,
    selectedAddress?.id,
    paymentMethod,
    platformVoucherCode,
    shippingVoucherCode,
    storeVoucherCode,
    storeFulfillment,
    storeService,
    storeSlotId,
    storeNote,
  ]);

  const lastSignatureRef = useRef<string>(checkoutPayloadSignature);

  // Whether React Query is currently hydrating remote cart and address data
  const isHydrating = cartQuery.isLoading || addressesQuery.isLoading;

  const hasReconciledRef = useRef(false);

  // Recovery effect: ONLY runs after cart and addresses have completed hydration.
  // Never evaluates signatures or deletes pending checkout intents prematurely (Requirement 2, 4).
  useEffect(() => {
    if (isHydrating || hasReconciledRef.current) return;
    hasReconciledRef.current = true;

    let isMounted = true;
    (async () => {
      try {
        const stored = await secureStorage.get(PENDING_INTENT_KEY);
        if (!stored || !isMounted) return;

        const intent = JSON.parse(stored) as PersistedCheckoutIntent;

        // Security check: Must belong to currently logged in buyer (Requirement 11)
        if (!session?.userId || intent.userId !== session.userId) {
          return;
        }

        // TTL check: Intent older than 24 hours is safely discarded
        const ageMs = Date.now() - new Date(intent.createdAt).getTime();
        if (ageMs > 24 * 60 * 60 * 1000) {
          await secureStorage.remove(PENDING_INTENT_KEY);
          return;
        }

        setRecoveryInfo({ status: 'RECONCILING', message: 'Đang kiểm tra trạng thái đơn hàng trước đó...' });

        // Query backend for this idempotency key (Requirement 5, 6)
        let status;
        try {
          status = await getCheckoutStatus(intent.idempotencyKey);
        } catch {
          // If network error during status check, leave intent intact for manual retry
          if (isMounted) setRecoveryInfo({ status: 'IDLE' });
          return;
        }

        if (!isMounted) return;

        // Case A: Order already committed on backend before/during crash (Requirement 7)
        if (status.found && status.maNhomDonHang) {
          await secureStorage.remove(PENDING_INTENT_KEY);
          await secureStorage.remove('pending_checkout');
          idempotencyKeyRef.current = null;
          qc.invalidateQueries({ queryKey: ['cart'] });
          qc.invalidateQueries({ queryKey: ['orders'] });
          qc.invalidateQueries({ queryKey: ['checkout', 'buyer-wallet'] });

          setRecoveryInfo({
            status: 'ORDER_CONFIRMED',
            message: 'Đơn hàng trước đó của bạn đã được hệ thống ghi nhận thành công!',
            recoveredOrder: {
              groupId: status.maNhomDonHang,
              total: status.tongThanhToan ?? 0,
              ordersCount: status.orders?.length ?? 1,
            },
          });
          return;
        }

        // Case B: Order NOT committed on backend (Requirement 8)
        // Check if server cart still contains the same items
        const currentItems = activeLines
          .map((l) => ({ lotId: l.lotId, quantity: l.quantity }))
          .sort((a, b) => a.lotId - b.lotId);

        const intentItems = [...(intent.items ?? [])].sort((a, b) => a.lotId - b.lotId);
        const itemsMatch =
          currentItems.length > 0 &&
          JSON.stringify(currentItems) === JSON.stringify(intentItems);

        if (itemsMatch) {
          // Rehydrate form draft state so user doesn't lose selections
          if (intent.addressId != null) setSelectedAddressId(intent.addressId);
          if (intent.paymentMethod) setUserPaymentMethod(intent.paymentMethod);
          if (intent.platformVoucher) setPlatformVoucherCode(intent.platformVoucher);
          if (intent.shippingVoucher) setShippingVoucherCode(intent.shippingVoucher);
          if (intent.storeVouchers) setStoreVoucherCode(intent.storeVouchers);
          if (intent.storeFulfillment) setStoreFulfillment(intent.storeFulfillment);
          if (intent.storeService) setStoreService(intent.storeService);
          if (intent.storeSlotId) setStoreSlotId(intent.storeSlotId);
          if (intent.storeNote) setStoreNote(intent.storeNote);

          // Restore safe idempotency key
          idempotencyKeyRef.current = intent.idempotencyKey;

          setRecoveryInfo({
            status: 'RESTORED',
            message: 'Đã khôi phục phiên đặt hàng trước đó. Bạn có thể tiếp tục đặt hàng an toàn.',
          });
        } else {
          // Cart was modified or emptied without order commit -> discard old intent (Requirement 9)
          await secureStorage.remove(PENDING_INTENT_KEY);
          await secureStorage.remove('pending_checkout');
          idempotencyKeyRef.current = null;

          setRecoveryInfo({
            status: 'DISCARDED',
            message: 'Giỏ hàng đã thay đổi so với phiên trước, yêu cầu thanh toán mới sẽ được tạo.',
          });
        }
      } catch {
        if (isMounted) setRecoveryInfo({ status: 'IDLE' });
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isHydrating, session?.userId, activeLines, qc]);

  // When checkout parameters change AFTER reconciliation, invalidate key and purge storage (Requirement 9, 10)
  useEffect(() => {
    if (lastSignatureRef.current !== checkoutPayloadSignature) {
      lastSignatureRef.current = checkoutPayloadSignature;
      idempotencyKeyRef.current = null;
      void secureStorage.remove(PENDING_INTENT_KEY);
      void secureStorage.remove('pending_checkout');
    }
  }, [checkoutPayloadSignature]);

  const getStableIdempotencyKey = useCallback(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `REQ-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    }
    return idempotencyKeyRef.current;
  }, []);

  const resetIdempotencyKey = useCallback(() => {
    idempotencyKeyRef.current = null;
  }, []);

  // Validation before submission
  const validationError = useMemo(() => {
    if (evaluationQuery.isFetching) return 'Đang đánh giá phương thức nhận hàng. Vui lòng chờ.';
    if (evaluationQuery.error) return evaluationQuery.error.message;
    if (!evaluationQuery.data) return 'Chưa có kết quả đánh giá phương thức nhận hàng.';
    for (const g of storeGroups) {
      const method = getFulfillment(g.storeId) === 'STORE_PICKUP' ? 'STORE_PICKUP' : getService(g.storeId);
      const option = evaluationQuery.data.options.find(o => o.maCuaHang === g.storeId && o.method === method);
      if (!option || (option.enforced !== false && !option.canSelect)) return option?.reasons.map(r => r.message).join(' ') || 'Phương thức nhận hàng chưa đủ điều kiện.';
    }
    if (activeLines.length === 0) return 'Giỏ hàng không có sản phẩm hợp lệ để đặt hàng.';
    if (anyDelivery && !selectedAddress) return 'Vui lòng chọn hoặc thêm địa chỉ nhận hàng.';
    for (const g of pickupStores) {
      if (pickupLoading[g.storeId]) return 'Đang cập nhật khung giờ nhận hàng. Vui lòng chờ.';
      if (pickupErrors[g.storeId]) return pickupErrors[g.storeId];
      if (!(pickupSlotsData[g.storeId] ?? []).some((s) => s.maKhungGio === getSlotId(g.storeId))) {
        return `Vui lòng chọn khung giờ nhận tại quán cho cửa hàng ${g.storeName}.`;
      }
    }
    if (paymentMethod === 'WALLET') {
      if (!walletQuery.data && !walletQuery.isLoading) {
        return 'Không thể xác minh số dư Ví StillGood từ hệ thống.';
      }
      if (walletQuery.data && walletQuery.data.soDu < finalTotal) {
        return 'Số dư Ví StillGood không đủ để thanh toán.';
      }
    }
    return null;
  }, [
    activeLines,
    anyDelivery,
    selectedAddress,
    pickupStores,
    getSlotId,
    pickupLoading, pickupErrors, pickupSlotsData,
    paymentMethod,
    walletQuery.data,
    walletQuery.isLoading,
    finalTotal,
    evaluationQuery.data, evaluationQuery.isFetching, evaluationQuery.error, storeGroups, getFulfillment, getService,
  ]);

  // Submit Order Mutation
  const checkoutMutation = useMutation<CheckoutResponse, Error, void>({
    mutationFn: async () => {
      if (validationError) throw new Error(validationError);

      const storesPayload: CheckoutStoreChoice[] = storeGroups.map((g) => {
        const storeId = g.storeId;
        const ful = getFulfillment(storeId);
        const isDelivery = ful === 'DELIVERY';

        return {
          maCuaHang: storeId,
          loaiNhanHang: ful,
          maDiaChi: isDelivery ? selectedAddress?.id ?? null : null,
          loaiDichVu: isDelivery ? getService(storeId) : null,
          pickupSlot: !isDelivery
            ? {
                maCuaHang: storeId,
                maKhungGio: getSlotId(storeId)!,
                ngayNhan: getDate(storeId),
              }
            : null,
          maKhuyenMai: (storeVoucherCode[storeId] ?? '').trim() || null,
        };
      });

      const notesList = storeGroups
        .map((g) => ({
          name: g.storeName,
          text: (storeNote[g.storeId] ?? '').trim(),
        }))
        .filter((n) => n.text);

      const combinedNote = (
        notesList.length === 1 && storeGroups.length === 1
          ? notesList[0]?.text ?? ''
          : notesList.map((n) => `[${n.name}] ${n.text}`).join('\n')
      ).slice(0, 500);

      const idempotencyKey = getStableIdempotencyKey();

      // Persist full in-flight checkout intent to survive app kill / restart (Requirement 3)
      const intent: PersistedCheckoutIntent = {
        idempotencyKey,
        userId: session?.userId ?? 0,
        createdAt: new Date().toISOString(),
        signature: checkoutPayloadSignature,
        items: activeLines.map((l) => ({ lotId: l.lotId, quantity: l.quantity })),
        addressId: selectedAddress?.id ?? null,
        paymentMethod,
        platformVoucher: platformVoucherCode,
        shippingVoucher: shippingVoucherCode,
        storeVouchers: storeVoucherCode,
        storeFulfillment,
        storeService,
        storeSlotId,
        storeNote,
      };
      await secureStorage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      const checkoutReq: CheckoutRequest = {
        xacNhanGiaoHang: evaluationQuery.data?.confirmation ?? null,
        stores: storesPayload,
        ghiChu: combinedNote || null,
        phuongThucThanhToan: paymentMethod,
        maKhuyenMaiSan: platformVoucherCode.trim() || null,
        maKhuyenMaiVanChuyen: shippingVoucherCode.trim() || null,
        maLoList: activeLotIds,
        items: activeLines.map((l) => ({ maLo: l.lotId, soLuong: l.quantity })),
        maYeuCauThanhToan: idempotencyKey,
      };

      return submitCheckout(checkoutReq);
    },
    onError: () => { void qc.invalidateQueries({ queryKey: ['checkout', 'fulfillment'] }); },
    onSuccess: async () => {
      await secureStorage.remove(PENDING_INTENT_KEY);
      await secureStorage.remove('pending_checkout');
      resetIdempotencyKey();
      qc.invalidateQueries({ queryKey: ['cart'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['checkout', 'buyer-wallet'] });
    },
  });

  return {
    cartLoading: cartQuery.isLoading,
    storeGroups,
    activeLines,
    addresses,
    selectedAddress,
    setSelectedAddressId,
    // Per-store values & setters
    getFulfillment,
    setFulfillmentForStore,
    getService,
    setServiceForStore,
    getDate,
    setDateForStore,
    getSlotId,
    setSlotIdForStore,
    storeVoucherCode,
    setVoucherCodeForStore,
    storeNote,
    setNoteForStore,
    // Pickup slots & shipping quotes
    pickupSlotsData,
    fulfillmentOptions: evaluationQuery.data?.options ?? [],
    fulfillmentMode: evaluationQuery.data?.mode,
    fulfillmentLoading: evaluationQuery.isFetching,
    pickupLoading,
    pickupErrors, dateOptions, retryPickup: () => pickupSlotsQuery.refetch(),
    shippingQuotes,
    shippingLoading,
    shippingErrors,
    // Vouchers
    platformVoucherCode,
    setPlatformVoucherCode,
    shippingVoucherCode,
    setShippingVoucherCode,
    availablePlatformVouchers,
    availableShippingVouchers,
    getStoreAvailableVouchers,
    stackPreview,
    stackLoading: stackPreviewQuery.isLoading,
    // Payments
    paymentMethod,
    setPaymentMethod: setUserPaymentMethod,
    allowedPayments,
    paymentReason,
    wallet: walletQuery.data,
    // Totals
    itemsTotal,
    shippingTotal,
    sellerDiscount,
    platformDiscount,
    freeshipDiscount,
    finalTotal,
    // Recovery & Hydration State
    recoveryInfo,
    isHydrating,
    isReconciling: recoveryInfo.status === 'RECONCILING',
    // Actions
    validationError,
    submitCheckout: checkoutMutation.mutateAsync,
    isSubmitting: checkoutMutation.isPending,
    submitError: checkoutMutation.error,
    submitData: checkoutMutation.data,
  };
}
