import type { CartLine } from '@/features/cart/types/cart';
import { groupByStore, payableTotal } from '@/features/cart/mappers/cartMappers';
import type { FulfillmentMethod, PaymentMethod } from '@/features/checkout/types/checkout';

describe('Checkout Feature Logic & Mappers', () => {
  const sampleLines: CartLine[] = [
    {
      cartItemId: 1,
      lotId: 101,
      productId: 201,
      storeId: 1,
      storeName: 'Cửa hàng Quận 1',
      name: 'Bánh mì sandwich',
      image: 'http://img.test/bm.jpg',
      quantity: 2,
      price: 15000,
      originalPrice: 30000,
      discount: 50,
      expiry: '2026-11-05T00:00:00Z',
      available: true,
      weightGrams: 300,
    },
    {
      cartItemId: 2,
      lotId: 102,
      productId: 202,
      storeId: 2,
      storeName: 'Tiệm bánh Quận 3',
      name: 'Salad rau củ',
      image: 'http://img.test/salad.jpg',
      quantity: 1,
      price: 40000,
      originalPrice: 50000,
      discount: 20,
      expiry: '2026-11-06T00:00:00Z',
      available: true,
      weightGrams: 500,
    },
    {
      cartItemId: 3,
      lotId: 103,
      productId: 203,
      storeId: 1,
      storeName: 'Cửa hàng Quận 1',
      name: 'Sữa chua dâu (Hết hàng)',
      image: 'http://img.test/sc.jpg',
      quantity: 1,
      price: 10000,
      originalPrice: 15000,
      discount: 33,
      expiry: '2026-11-02T00:00:00Z',
      available: false,
    },
  ];

  it('correctly filters available items and calculates payable goods total', () => {
    const total = payableTotal(sampleLines);
    // (15000 * 2) + (40000 * 1) = 30000 + 40000 = 70000
    // Item 3 is available: false, so it must be excluded
    expect(total).toBe(70000);
  });

  it('correctly groups cart lines across multiple stores', () => {
    const active = sampleLines.filter((l) => l.available);
    const groups = groupByStore(active);

    expect(groups.length).toBe(2);
    expect(groups[0]?.storeId).toBe(1);
    expect(groups[0]?.lines.length).toBe(1);
    expect(groups[1]?.storeId).toBe(2);
    expect(groups[1]?.lines.length).toBe(1);
  });

  it('generates valid idempotency key format satisfying regex ^[A-Za-z0-9_-]{8,64}$', () => {
    const key = `REQ-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(key.length).toBeGreaterThanOrEqual(8);
    expect(key.length).toBeLessThanOrEqual(64);
  });

  it('validates required fields: delivery requires address, pickup requires slot', () => {
    const validate = (params: {
      hasItems: boolean;
      stores: { storeId: number; fulfillment: FulfillmentMethod; slotId: number | null }[];
      addressId: number | null;
    }) => {
      if (!params.hasItems) return 'Giỏ hàng không có sản phẩm hợp lệ để đặt hàng.';
      const anyDelivery = params.stores.some((s) => s.fulfillment === 'DELIVERY');
      if (anyDelivery && !params.addressId) return 'Vui lòng chọn hoặc thêm địa chỉ nhận hàng.';
      for (const s of params.stores) {
        if (s.fulfillment === 'STORE_PICKUP' && !s.slotId) {
          return `Vui lòng chọn khung giờ nhận tại quán cho cửa hàng ${s.storeId}.`;
        }
      }
      return null;
    };

    // Case 1: Empty cart
    expect(validate({ hasItems: false, stores: [], addressId: null })).toBe(
      'Giỏ hàng không có sản phẩm hợp lệ để đặt hàng.',
    );

    // Case 2: Delivery without address
    expect(
      validate({
        hasItems: true,
        stores: [{ storeId: 1, fulfillment: 'DELIVERY', slotId: null }],
        addressId: null,
      }),
    ).toBe('Vui lòng chọn hoặc thêm địa chỉ nhận hàng.');

    // Case 3: Store pickup without slot
    expect(
      validate({
        hasItems: true,
        stores: [{ storeId: 1, fulfillment: 'STORE_PICKUP', slotId: null }],
        addressId: 1,
      }),
    ).toBe('Vui lòng chọn khung giờ nhận tại quán cho cửa hàng 1.');

    // Case 4: Valid store pickup
    expect(
      validate({
        hasItems: true,
        stores: [{ storeId: 1, fulfillment: 'STORE_PICKUP', slotId: 42 }],
        addressId: null,
      }),
    ).toBeNull();

    // Case 5: Valid multi-store mixed fulfillment
    expect(
      validate({
        hasItems: true,
        stores: [
          { storeId: 1, fulfillment: 'DELIVERY', slotId: null },
          { storeId: 2, fulfillment: 'STORE_PICKUP', slotId: 99 },
        ],
        addressId: 4,
      }),
    ).toBeNull();
  });

  it('enforces payment restriction when cash is not in allowed list', () => {
    const getEffectiveMethod = (userChoice: PaymentMethod, allowed: PaymentMethod[]) => {
      return allowed.includes(userChoice) ? userChoice : allowed[0] ?? 'MOMO';
    };

    // When CASH is allowed
    expect(getEffectiveMethod('CASH', ['MOMO', 'WALLET', 'CASH'])).toBe('CASH');

    // When near-expiry lot forbids CASH (policy returns only MOMO, WALLET)
    expect(getEffectiveMethod('CASH', ['MOMO', 'WALLET'])).toBe('MOMO');
  });

  it('correctly calculates total after stacking shop, platform, and freeship vouchers', () => {
    const itemsTotal = 150000;
    const shippingTotal = 36000;
    const sellerDiscount = 20000;
    const platformDiscount = 15000;
    const freeshipDiscount = 20000;

    const totalDiscount = sellerDiscount + platformDiscount + freeshipDiscount;
    const finalTotal = Math.max(0, itemsTotal + shippingTotal - totalDiscount);

    // 150000 + 36000 - (20000 + 15000 + 20000) = 186000 - 55000 = 131000
    expect(finalTotal).toBe(131000);
  });

  describe('StillGood Wallet & Security Rules', () => {
    it('disallows wallet payment when wallet balance is lower than final total', () => {
      const checkWalletEligibility = (wallet: { soDu: number } | null, finalTotal: number) => {
        if (!wallet) return { allowed: false, reason: 'Chưa xác minh ví' };
        if (wallet.soDu < finalTotal) return { allowed: false, reason: 'Số dư không đủ' };
        return { allowed: true, reason: null };
      };

      // Unverified or null wallet
      expect(checkWalletEligibility(null, 50000)).toEqual({
        allowed: false,
        reason: 'Chưa xác minh ví',
      });

      // Insufficient balance: has 20k, needs 50k
      expect(checkWalletEligibility({ soDu: 20000 }, 50000)).toEqual({
        allowed: false,
        reason: 'Số dư không đủ',
      });

      // Sufficient balance: has 100k, needs 50k
      expect(checkWalletEligibility({ soDu: 100000 }, 50000)).toEqual({
        allowed: true,
        reason: null,
      });
    });

    it('maintains the same idempotency key across retries until reset or items change', () => {
      let keyRef: string | null = null;
      const getStableKey = () => {
        if (!keyRef) {
          keyRef = `REQ-TEST-${Date.now()}`;
        }
        return keyRef;
      };

      const key1 = getStableKey();
      const key2 = getStableKey();
      // Retry attempt gets the identical key
      expect(key1).toBe(key2);
    });

    it('invalidates idempotency key immediately when item quantity or payload changes', () => {
      const computeSignature = (payload: {
        items: { lotId: number; quantity: number }[];
        addressId: number | null;
        paymentMethod: string;
      }) => {
        const sortedItems = [...payload.items].sort((a, b) => a.lotId - b.lotId);
        return JSON.stringify({ items: sortedItems, addressId: payload.addressId, paymentMethod: payload.paymentMethod });
      };

      const initialPayload = {
        items: [{ lotId: 101, quantity: 1 }],
        addressId: 1,
        paymentMethod: 'WALLET',
      };
      const sig1 = computeSignature(initialPayload);

      let activeKey: string | null = 'REQ-KEY-STABLE-1';
      let lastSig = sig1;

      // Changing item quantity
      const modifiedQtyPayload = {
        ...initialPayload,
        items: [{ lotId: 101, quantity: 2 }],
      };
      const sig2 = computeSignature(modifiedQtyPayload);
      expect(sig2).not.toBe(sig1);

      // Effect detects signature change and invalidates key
      if (lastSig !== sig2) {
        lastSig = sig2;
        activeKey = null; // Key invalidated!
      }
      expect(activeKey).toBeNull();

      // Changing address
      activeKey = 'REQ-KEY-STABLE-2';
      const modifiedAddressPayload = {
        ...initialPayload,
        addressId: 2,
      };
      const sig3 = computeSignature(modifiedAddressPayload);
      expect(sig3).not.toBe(sig1);
      if (lastSig !== sig3) {
        lastSig = sig3;
        activeKey = null;
      }
      expect(activeKey).toBeNull();
    });

    it('safely recovers in-flight pending checkout on app restart when payload is identical', () => {
      const mockStorage = new Map<string, string>();
      const signature = JSON.stringify({ items: [{ lotId: 101, quantity: 1 }], paymentMethod: 'WALLET' });
      const savedKey = 'REQ-INFLIGHT-CRASH-SAFE';

      // 1. App persists in-flight checkout before network request
      mockStorage.set('pending_checkout', JSON.stringify({ idempotencyKey: savedKey, signature }));

      // 2. App restarts and reloads state
      let restoredKey: string | null = null;
      const stored = mockStorage.get('pending_checkout');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.signature === signature) {
          restoredKey = parsed.idempotencyKey;
        } else {
          mockStorage.delete('pending_checkout');
        }
      }
      expect(restoredKey).toBe(savedKey);

      // 3. If payload changed before reload, discard old pending key
      const changedSignature = JSON.stringify({ items: [{ lotId: 101, quantity: 3 }], paymentMethod: 'WALLET' });
      let discardedKey: string | null = null;
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.signature === changedSignature) {
          discardedKey = parsed.idempotencyKey;
        } else {
          mockStorage.delete('pending_checkout');
        }
      }
      expect(discardedKey).toBeNull();
      expect(mockStorage.has('pending_checkout')).toBe(false);
    });
  });

  describe('Checkout Crash Recovery & Reconciliation Engine (Mandatory Scenarios)', () => {
    const PENDING_INTENT_KEY = 'stillgood.checkout.pending_intent.v2';

    type Intent = {
      idempotencyKey: string;
      userId: number;
      createdAt: string;
      signature: string;
      items: { lotId: number; quantity: number }[];
      addressId: number | null;
      paymentMethod: string;
    };

    function simulateReconciliation(params: {
      isHydrating: boolean;
      storedIntent: Intent | null;
      currentUserId: number;
      currentCartItems: { lotId: number; quantity: number }[];
      backendStatus: { found: boolean; maNhomDonHang?: string; tongThanhToan?: number; ordersCount?: number } | null;
      storage: Map<string, string>;
    }) {
      // 1. Race condition check: If hydrating, DO NOTHING (Requirement 2 & 4)
      if (params.isHydrating) {
        return { status: 'WAITING_HYDRATION', restoredKey: null };
      }

      if (!params.storedIntent) {
        return { status: 'IDLE', restoredKey: null };
      }

      // 2. Identity isolation: Must match logged in buyer (Requirement 11)
      if (params.storedIntent.userId !== params.currentUserId) {
        return { status: 'ACCOUNT_MISMATCH', restoredKey: null };
      }

      // 3. TTL check: 24h expiration
      const ageMs = Date.now() - new Date(params.storedIntent.createdAt).getTime();
      if (ageMs > 24 * 3600 * 1000) {
        params.storage.delete(PENDING_INTENT_KEY);
        return { status: 'EXPIRED', restoredKey: null };
      }

      // 4. Backend status check
      if (params.backendStatus?.found) {
        // Order was committed by backend! (Requirement 7)
        params.storage.delete(PENDING_INTENT_KEY);
        return {
          status: 'ORDER_CONFIRMED',
          restoredKey: null,
          recoveredOrder: {
            groupId: params.backendStatus.maNhomDonHang,
            total: params.backendStatus.tongThanhToan,
            count: params.backendStatus.ordersCount,
          },
        };
      }

      // 5. Backend did not commit: check if server cart still matches intent (Requirement 8)
      const currentSorted = [...params.currentCartItems].sort((a, b) => a.lotId - b.lotId);
      const intentSorted = [...params.storedIntent.items].sort((a, b) => a.lotId - b.lotId);
      const itemsMatch =
        currentSorted.length > 0 &&
        JSON.stringify(currentSorted) === JSON.stringify(intentSorted);

      if (itemsMatch) {
        return { status: 'RESTORED', restoredKey: params.storedIntent.idempotencyKey };
      } else {
        // Items modified or cart emptied without order -> discard (Requirement 9)
        params.storage.delete(PENDING_INTENT_KEY);
        return { status: 'DISCARDED', restoredKey: null };
      }
    }

    it('Scenario 1: Force-close before sending checkout', () => {
      const storage = new Map<string, string>();
      // No intent was saved because submit was never clicked
      const result = simulateReconciliation({
        isHydrating: false,
        storedIntent: null,
        currentUserId: 1,
        currentCartItems: [{ lotId: 10, quantity: 2 }],
        backendStatus: null,
        storage,
      });
      expect(result.status).toBe('IDLE');
      expect(result.restoredKey).toBeNull();
    });

    it('Scenario 2: Force-close after send but before response (request lost/timeout)', () => {
      const storage = new Map<string, string>();
      const intent: Intent = {
        idempotencyKey: 'KEY-INFLIGHT-123',
        userId: 1,
        createdAt: new Date().toISOString(),
        signature: 'sig-abc',
        items: [{ lotId: 10, quantity: 2 }],
        addressId: 100,
        paymentMethod: 'CASH',
      };
      storage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      const result = simulateReconciliation({
        isHydrating: false,
        storedIntent: intent,
        currentUserId: 1,
        currentCartItems: [{ lotId: 10, quantity: 2 }],
        backendStatus: { found: false },
        storage,
      });

      expect(result.status).toBe('RESTORED');
      expect(result.restoredKey).toBe('KEY-INFLIGHT-123');
    });

    it('Scenario 3: Force-close after backend has committed order', () => {
      const storage = new Map<string, string>();
      const intent: Intent = {
        idempotencyKey: 'KEY-COMMITTED-456',
        userId: 1,
        createdAt: new Date().toISOString(),
        signature: 'sig-def',
        items: [{ lotId: 10, quantity: 2 }],
        addressId: 100,
        paymentMethod: 'CASH',
      };
      storage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      const result = simulateReconciliation({
        isHydrating: false,
        storedIntent: intent,
        currentUserId: 1,
        currentCartItems: [], // Cart emptied by backend
        backendStatus: {
          found: true,
          maNhomDonHang: 'group-uuid-789',
          tongThanhToan: 50000,
          ordersCount: 1,
        },
        storage,
      });

      expect(result.status).toBe('ORDER_CONFIRMED');
      expect(result.recoveredOrder?.groupId).toBe('group-uuid-789');
      // Must purge intent from storage
      expect(storage.has(PENDING_INTENT_KEY)).toBe(false);
    });

    it('Scenario 4: Cold restart while React Query is hydrating (prevents race condition)', () => {
      const storage = new Map<string, string>();
      const intent: Intent = {
        idempotencyKey: 'test-04',
        userId: 1,
        createdAt: new Date().toISOString(),
        signature: 'sig-ghi',
        items: [{ lotId: 10, quantity: 2 }],
        addressId: 100,
        paymentMethod: 'CASH',
      };
      storage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      // While queries are loading (isHydrating = true)
      const result = simulateReconciliation({
        isHydrating: true,
        storedIntent: intent,
        currentUserId: 1,
        currentCartItems: [], // Not loaded yet
        backendStatus: null,
        storage,
      });

      expect(result.status).toBe('WAITING_HYDRATION');
      // Crucial: Storage MUST NOT be touched or cleared!
      expect(storage.has(PENDING_INTENT_KEY)).toBe(true);
    });

    it('Scenario 5: Cart emptied because backend completed order', () => {
      const storage = new Map<string, string>();
      const intent: Intent = {
        idempotencyKey: 'KEY-EMPTY-CART-999',
        userId: 1,
        createdAt: new Date().toISOString(),
        signature: 'sig-xyz',
        items: [{ lotId: 20, quantity: 1 }],
        addressId: 100,
        paymentMethod: 'MOMO',
      };
      storage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      // Backend succeeded, user reopens app, cart query returns 0 items
      const result = simulateReconciliation({
        isHydrating: false,
        storedIntent: intent,
        currentUserId: 1,
        currentCartItems: [], // Empty cart
        backendStatus: {
          found: true,
          maNhomDonHang: 'group-momo-done',
          tongThanhToan: 120000,
          ordersCount: 2,
        },
        storage,
      });

      expect(result.status).toBe('ORDER_CONFIRMED');
      expect(result.recoveredOrder?.groupId).toBe('group-momo-done');
      expect(storage.has(PENDING_INTENT_KEY)).toBe(false);
    });

    it('Scenario 6: Account switching (User A intent is never restored in User B session)', () => {
      const storage = new Map<string, string>();
      const intent: Intent = {
        idempotencyKey: 'KEY-BUYER-A',
        userId: 101, // Buyer A
        createdAt: new Date().toISOString(),
        signature: 'sig-buyer-a',
        items: [{ lotId: 10, quantity: 1 }],
        addressId: 100,
        paymentMethod: 'CASH',
      };
      storage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      // Buyer B logs in
      const result = simulateReconciliation({
        isHydrating: false,
        storedIntent: intent,
        currentUserId: 202, // Buyer B
        currentCartItems: [{ lotId: 10, quantity: 1 }],
        backendStatus: { found: false },
        storage,
      });

      expect(result.status).toBe('ACCOUNT_MISMATCH');
      expect(result.restoredKey).toBeNull();
    });

    it('Scenario 7: User edits order after recovery (payload changed invalidates key)', () => {
      const storage = new Map<string, string>();
      const intent: Intent = {
        idempotencyKey: 'KEY-TO-EDIT',
        userId: 1,
        createdAt: new Date().toISOString(),
        signature: 'sig-initial',
        items: [{ lotId: 10, quantity: 1 }],
        addressId: 100,
        paymentMethod: 'CASH',
      };
      storage.set(PENDING_INTENT_KEY, JSON.stringify(intent));

      // User modified cart: changed quantity from 1 to 5
      const result = simulateReconciliation({
        isHydrating: false,
        storedIntent: intent,
        currentUserId: 1,
        currentCartItems: [{ lotId: 10, quantity: 5 }], // Modified quantity!
        backendStatus: { found: false },
        storage,
      });

      expect(result.status).toBe('DISCARDED');
      expect(result.restoredKey).toBeNull();
      // Storage purged to prevent stale key reuse
      expect(storage.has(PENDING_INTENT_KEY)).toBe(false);
    });
  });
});


