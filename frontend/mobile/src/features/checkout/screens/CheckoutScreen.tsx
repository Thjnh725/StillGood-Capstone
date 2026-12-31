import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { RequireBuyer } from '@/shared/ui/RequireLogin';
import { EmptyView, LoadingView } from '@/shared/ui/StateViews';
import { money } from '@/shared/utils/format';

import { createMomoPayment, simulatePayment } from '../api/checkoutApi';
import { CheckoutAddressCard } from '../components/CheckoutAddressCard';
import { CheckoutPaymentMethodSelector } from '../components/CheckoutPaymentMethodSelector';
import { CheckoutStoreGroup } from '../components/CheckoutStoreGroup';
import { CheckoutSummaryFooter } from '../components/CheckoutSummaryFooter';
import { CheckoutVoucherSection } from '../components/CheckoutVoucherSection';
import { useCheckout } from '../hooks/useCheckout';
import type { CheckoutResponse } from '../types/checkout';

function CheckoutContent() {
  const router = useRouter();
  const checkout = useCheckout();

  // Address picker modal
  const [addressModalVisible, setAddressModalVisible] = useState(false);

  // Success state
  const [successResult, setSuccessResult] = useState<CheckoutResponse | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [openingMomo, setOpeningMomo] = useState(false);
  const [simMessage, setSimMessage] = useState<string | null>(null);

  // Deep link listener for MoMo return callback (e.g., stillgood://payment-callback?resultCode=0)
  useEffect(() => {
    const handleUrl = (event: { url: string }) => {
      const url = event.url;
      if (url.includes('payment-callback') || url.includes('partnerCode=MOMO')) {
        // Security requirement: Never trust deep link URL parameters directly from client.
        // Always trigger backend reconciliation and query actual verified order status from server.
        Alert.alert(
          'Đã nhận phản hồi từ MoMo',
          'Đang kiểm tra và đồng bộ trạng thái thanh toán thực tế với hệ thống máy chủ...',
          [
            {
              text: 'Kiểm tra đơn hàng',
              onPress: () => router.replace('/(tabs)/orders'),
            },
          ],
        );
      }
    };

    const sub = Linking.addEventListener('url', handleUrl);
    return () => sub.remove();
  }, [router]);

  if (checkout.cartLoading || checkout.isReconciling) return <LoadingView />;

  // Case: Order was already committed on backend before/during app crash, even if cart is now empty! (Requirement 7)
  if (checkout.recoveryInfo.status === 'ORDER_CONFIRMED' && checkout.recoveryInfo.recoveredOrder) {
    const rec = checkout.recoveryInfo.recoveredOrder;
    return (
      <View style={styles.root}>
        <View style={styles.successCard}>
          <Text style={styles.successIcon}>🎉</Text>
          <Text style={styles.successTitle}>Đơn hàng đã được ghi nhận!</Text>
          <Text style={styles.successDesc}>
            {checkout.recoveryInfo.message ?? 'Đơn hàng của bạn đã được hệ thống máy chủ tạo thành công từ phiên trước.'}
          </Text>

          <View style={styles.orderInfoBox}>
            <Text style={styles.orderInfoLabel}>Mã nhóm đơn: {rec.groupId}</Text>
            <Text style={styles.orderInfoLabel}>Tổng thanh toán: {money(rec.total)}</Text>
            <Text style={styles.orderInfoLabel}>Số đơn con: {rec.ordersCount}</Text>
          </View>

          <Button
            label="Xem danh sách đơn hàng"
            variant="primary"
            onPress={() => router.replace('/(tabs)/orders')}
            style={{ marginTop: 16 }}
          />
        </View>
      </View>
    );
  }

  if (checkout.storeGroups.length === 0 && !successResult) {
    return (
      <EmptyView
        title="Giỏ hàng trống"
        text="Không có sản phẩm nào sẵn sàng thanh toán."
      />
    );
  }

  // Handle Order Submit
  const handleOrderSubmit = async () => {
    try {
      const res = await checkout.submitCheckout();
      setSuccessResult(res);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Có lỗi xảy ra khi tạo đơn hàng.';
      Alert.alert('Không thể đặt hàng', msg);
    }
  };

  // Open Real MoMo Sandbox Gateway
  const handleOpenMomoSandbox = async () => {
    if (!successResult) return;
    setOpeningMomo(true);
    try {
      const res = await createMomoPayment({
        maNhomDonHang: successResult.maNhomDonHang,
        returnUrl: 'stillgood://payment-callback',
      });
      if (res.payUrl) {
        await Linking.openURL(res.payUrl);
      } else {
        Alert.alert('MoMo Sandbox', 'Cổng thanh toán MoMo không trả về payUrl.');
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Lỗi kết nối MoMo Sandbox';
      Alert.alert(
        'MoMo Sandbox (Môi trường phát triển)',
        `${msg}\n\n(MoMo Gateway phản hồi từ chối đối tác kiểm thử. Bạn có thể sử dụng các nút mô phỏng bên dưới để hoàn tất kiểm thử đơn hàng.)`,
      );
    } finally {
      setOpeningMomo(false);
    }
  };

  // Handle MoMo Simulation for test environment
  const handleSimulate = async (action: 'DEMO_SUCCESS' | 'DEMO_FAILED' | 'DEMO_CANCELLED') => {
    if (!successResult) return;
    setSimulating(true);
    try {
      const res = await simulatePayment(successResult.maNhomDonHang, action);
      setSimMessage(res.message);
      Alert.alert(
        action === 'DEMO_SUCCESS' ? 'Thanh toán thành công' : 'Giao dịch đã kết thúc',
        res.message,
        [
          {
            text: 'Xem đơn hàng',
            onPress: () => {
              router.replace('/(tabs)/orders');
            },
          },
        ],
      );
    } catch (e: unknown) {
      const err = e instanceof Error ? e.message : 'Lỗi mô phỏng thanh toán';
      Alert.alert('Lỗi', err);
    } finally {
      setSimulating(false);
    }
  };

  // If order was created successfully
  if (successResult) {
    const isMomo = checkout.paymentMethod === 'MOMO';
    const isWallet = checkout.paymentMethod === 'WALLET';

    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.successContainer}>
          <View style={styles.successCard}>
            <Text style={styles.successIcon}>🎉</Text>
            <Text style={styles.successTitle}>
              {isMomo ? 'Đơn hàng đã tạo, chờ thanh toán' : 'Đặt hàng thành công!'}
            </Text>
            <Text style={styles.successDesc}>
              {isMomo
                ? 'Đơn hàng của bạn đã được ghi nhận trên hệ thống. Tiếp tục xác nhận thanh toán MoMo.'
                : isWallet
                  ? 'Đã thanh toán thành công bằng Ví StillGood. Đơn hàng đang chờ cửa hàng xác nhận.'
                  : 'Đơn hàng của bạn đã được gửi tới cửa hàng. Bạn sẽ thanh toán tiền mặt khi nhận hàng.'}
            </Text>

            <View style={styles.infoBox}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Mã nhóm đơn:</Text>
                <Text style={styles.infoVal} numberOfLines={1}>
                  {successResult.maNhomDonHang}
                </Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Số đơn hàng tạo:</Text>
                <Text style={styles.infoVal}>{successResult.orders.length} đơn</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Tổng thanh toán:</Text>
                <Text style={styles.infoValTotal}>{money(successResult.tongThanhToan)}</Text>
              </View>
              {successResult.soDuVi != null && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Số dư ví còn lại:</Text>
                  <Text style={styles.infoVal}>{money(successResult.soDuVi)}</Text>
                </View>
              )}
            </View>

            {/* List of sub-orders */}
            <View style={styles.subOrdersList}>
              <Text style={styles.subOrdersTitle}>Chi tiết các đơn:</Text>
              {successResult.orders.map((o) => (
                <View key={o.maDonHang} style={styles.subOrderRow}>
                  <Text style={styles.subOrderText}>
                    Đơn #{o.maDonHang} ({o.trangThaiDonHang})
                  </Text>
                  <Text style={styles.subOrderPrice}>{money(o.tongTien)}</Text>
                </View>
              ))}
            </View>

            {/* MoMo Sandbox / Simulation Actions */}
            {isMomo && (
              <View style={styles.momoBox}>
                <Text style={styles.momoTitle}>Cổng thanh toán MoMo Sandbox</Text>
                <Text style={styles.momoHint}>
                  Khởi động thanh toán qua ứng dụng/cổng MoMo Sandbox hoặc mô phỏng kết quả:
                </Text>
                <Button
                  label="🚀 Mở cổng MoMo Sandbox"
                  onPress={() => void handleOpenMomoSandbox()}
                  loading={openingMomo}
                  style={{ marginBottom: 10 }}
                />
                <View style={styles.simButtonsRow}>
                  <Button
                    label="Mô phỏng: Thành công"
                    onPress={() => void handleSimulate('DEMO_SUCCESS')}
                    loading={simulating}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Mô phỏng: Hủy"
                    variant="outline"
                    onPress={() => void handleSimulate('DEMO_CANCELLED')}
                    loading={simulating}
                    style={{ flex: 1 }}
                  />
                </View>
                {simMessage && <Text style={styles.simNote}>{simMessage}</Text>}
              </View>
            )}

            <Button
              label="Xem danh sách đơn hàng"
              variant={isMomo ? 'outline' : 'primary'}
              onPress={() => router.replace('/(tabs)/orders')}
              style={{ marginTop: 12 }}
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  const anyDelivery = checkout.storeGroups.some(
    (g) => checkout.getFulfillment(g.storeId) === 'DELIVERY',
  );

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Recovery / State Reconciliation Banners */}
        {checkout.recoveryInfo.status === 'RESTORED' && (
          <View style={styles.recoveryBanner}>
            <Text style={styles.recoveryBannerText}>
              🔄 {checkout.recoveryInfo.message ?? 'Đã khôi phục phiên đặt hàng trước đó an toàn.'}
            </Text>
          </View>
        )}
        {checkout.recoveryInfo.status === 'DISCARDED' && (
          <View style={styles.discardBanner}>
            <Text style={styles.discardBannerText}>
              ℹ️ {checkout.recoveryInfo.message}
            </Text>
          </View>
        )}

        {/* Address Card */}
        <CheckoutAddressCard
          address={checkout.selectedAddress}
          onPressChange={() => setAddressModalVisible(true)}
          onPressRepair={() => router.push('/addresses')}
          isDeliveryNeeded={anyDelivery}
        />

        {/* Store Groups */}
        {checkout.storeGroups.map((group) => {
          const storeId = group.storeId;
          const storeVoucher = checkout.stackPreview?.stores.find(
            (s) => s.maCuaHang === storeId,
          )?.voucher;

          return (
            <CheckoutStoreGroup
              key={storeId}
              storeId={storeId}
              storeName={group.storeName}
              lines={group.lines}
              fulfillment={checkout.getFulfillment(storeId)}
              onChangeFulfillment={(val) => checkout.setFulfillmentForStore(storeId, val)}
              service={checkout.getService(storeId)}
              onChangeService={(val) => checkout.setServiceForStore(storeId, val)}
              shippingQuote={checkout.shippingQuotes[storeId]}
              shippingLoading={checkout.shippingLoading[storeId]}
              shippingError={checkout.shippingErrors[storeId]}
              selectedDate={checkout.getDate(storeId)}
              onChangeDate={(date) => checkout.setDateForStore(storeId, date)}
              pickupSlots={checkout.pickupSlotsData[storeId] ?? []}
              selectedSlotId={checkout.getSlotId(storeId)}
              onSelectSlot={(slotId) => checkout.setSlotIdForStore(storeId, slotId)}
              pickupLoading={checkout.pickupLoading[storeId]}
              fulfillmentOptions={checkout.fulfillmentOptions.filter(o => o.maCuaHang === storeId)}
              fulfillmentLoading={checkout.fulfillmentLoading}
                fulfillmentMode={checkout.fulfillmentMode}
              pickupError={checkout.pickupErrors[storeId]}
              onRetryPickup={() => { void checkout.retryPickup(); }}
              dateOptions={checkout.dateOptions}
              storeVoucherCode={checkout.storeVoucherCode[storeId] ?? ''}
              onChangeStoreVoucherCode={(code) => checkout.setVoucherCodeForStore(storeId, code)}
              storeVoucherPart={storeVoucher}
              availableStoreVouchers={checkout.getStoreAvailableVouchers(storeId)}
              storeNote={checkout.storeNote[storeId] ?? ''}
              onChangeStoreNote={(note) => checkout.setNoteForStore(storeId, note)}
            />
          );
        })}

        {/* Platform & Freeship Vouchers */}
        <CheckoutVoucherSection
          platformVoucherCode={checkout.platformVoucherCode}
          onChangePlatformVoucherCode={checkout.setPlatformVoucherCode}
          platformVoucherPart={checkout.stackPreview?.san}
          shippingVoucherCode={checkout.shippingVoucherCode}
          onChangeShippingVoucherCode={checkout.setShippingVoucherCode}
          shippingVoucherPart={checkout.stackPreview?.vanChuyen}
          availablePlatformVouchers={checkout.availablePlatformVouchers}
          availableShippingVouchers={checkout.availableShippingVouchers}
        />

        {/* Payment Methods */}
        <CheckoutPaymentMethodSelector
          paymentMethod={checkout.paymentMethod}
          onChangePaymentMethod={checkout.setPaymentMethod}
          allowedPayments={checkout.allowedPayments}
          paymentReason={checkout.paymentReason}
          wallet={checkout.wallet}
          finalTotal={checkout.finalTotal}
        />

        {/* Summary Footer */}
        <CheckoutSummaryFooter
          itemsTotal={checkout.itemsTotal}
          shippingTotal={checkout.shippingTotal}
          sellerDiscount={checkout.sellerDiscount}
          platformDiscount={checkout.platformDiscount}
          freeshipDiscount={checkout.freeshipDiscount}
          finalTotal={checkout.finalTotal}
          onSubmit={() => void handleOrderSubmit()}
          submitting={checkout.isSubmitting}
          disabled={!!checkout.validationError}
          disabledReason={checkout.validationError}
        />
      </ScrollView>

      {/* Address Selection Modal */}
      <Modal
        visible={addressModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddressModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn địa chỉ nhận hàng</Text>
              <Pressable onPress={() => setAddressModalVisible(false)} hitSlop={8}>
                <Text style={styles.modalClose}>✕</Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 300 }}>
              {checkout.addresses.map((a) => {
                const isSelected = checkout.selectedAddress?.id === a.id;
                return (
                  <Pressable
                    key={a.id}
                    style={[styles.addrOption, isSelected && styles.addrOptionActive]}
                    onPress={() => {
                      checkout.setSelectedAddressId(a.id);
                      setAddressModalVisible(false);
                    }}
                  >
                    <View style={styles.addrHeader}>
                      <Text style={styles.addrName}>{a.recipientName}</Text>
                      <Text style={styles.addrPhone}>({a.phone})</Text>
                      {a.isDefault && (
                        <View style={styles.modalDefBadge}>
                          <Text style={styles.modalDefText}>Mặc định</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.addrText}>{a.address}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Button
              label="+ Quản lý hoặc thêm địa chỉ mới"
              variant="outline"
              onPress={() => {
                setAddressModalVisible(false);
                router.push('/addresses');
              }}
              style={{ marginTop: 12 }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function CheckoutScreen() {
  return (
    <RequireBuyer>
      <CheckoutContent />
    </RequireBuyer>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  successContainer: {
    padding: 16,
    justifyContent: 'center',
    minHeight: '100%',
  },
  successCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  successIcon: {
    fontSize: 48,
  },
  successTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text,
    textAlign: 'center',
  },
  successDesc: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  infoBox: {
    width: '100%',
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: 12,
    gap: 8,
    marginVertical: 8,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  infoVal: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
    maxWidth: '65%',
  },
  infoValTotal: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.primary,
  },
  subOrdersList: {
    width: '100%',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  subOrdersTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  subOrderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  subOrderText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
  },
  subOrderPrice: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  momoBox: {
    width: '100%',
    backgroundColor: '#FDF2F8',
    borderRadius: radius.sm,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#FBCFE8',
    marginTop: 8,
  },
  momoTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#BE185D',
  },
  momoHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },
  simButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  simNote: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#047857',
    textAlign: 'center',
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    gap: 12,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  modalClose: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.textMuted,
  },
  addrOption: {
    padding: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    backgroundColor: colors.bg,
  },
  addrOptionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  addrHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  addrName: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  addrPhone: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  modalDefBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
  },
  modalDefText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: colors.primary,
  },
  addrText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text,
  },
  orderInfoBox: {
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    width: '100%',
    marginVertical: 12,
    gap: 4,
  },
  orderInfoLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  recoveryBanner: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 12,
  },
  recoveryBannerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#1e40af',
    lineHeight: 18,
  },
  discardBanner: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 12,
  },
  discardBannerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#92400e',
    lineHeight: 18,
  },
});
