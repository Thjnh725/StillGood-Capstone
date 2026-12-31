import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { formatApiDateTime } from '@/shared/utils/datetime';
import { expiryTag } from '@/shared/utils/expiry';
import { money } from '@/shared/utils/format';

import { useSellerOrderDetail, useUpdateOrderStatus } from '../hooks/useOrders';

export function OrderDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(id);

  const { data, isLoading, isError, error, refetch } = useSellerOrderDetail(orderId);
  const updateStatusMutation = useUpdateOrderStatus();

  if (isLoading) return <LoadingView message="Đang tải chi tiết đơn hàng..." />;
  if (isError || !data?.order) {
    return <ErrorView error={error} onRetry={() => void refetch()} />;
  }

  const { order, items = [] } = data;
  const isPickup = order.loaiNhanHang === 'STORE_PICKUP';

  const handleCallCustomer = () => {
    if (order.sdtNguoiNhan) {
      void Linking.openURL(`tel:${order.sdtNguoiNhan}`);
    }
  };

  const handleUpdateStatus = (status: string, label: string) => {
    Alert.alert('Cập nhật trạng thái', `Chuyển trạng thái đơn hàng sang "${label}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đồng ý',
        onPress: () => {
          updateStatusMutation.mutate(
            { orderId, status },
            {
              onSuccess: () => {
                void refetch();
              },
            },
          );
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* 1. Status Banner */}
        <View style={styles.statusBanner}>
          <View style={styles.statusBannerRow}>
            <Ionicons name="receipt" size={24} color="#087F45" />
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>Đơn hàng #{order.maDonHang}</Text>
              <Text style={styles.statusSub}>
                Trạng thái: <Text style={{ fontFamily: fonts.bold }}>{order.trangThaiDonHang}</Text>
              </Text>
            </View>
          </View>
          <Text style={styles.orderDate}>Đặt lúc: {formatApiDateTime(order.ngayDatHang)}</Text>
        </View>

        {/* 2. Customer & Handover Mode */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Thông tin nhận hàng</Text>
          <View style={styles.customerBox}>
            <View style={styles.customerInfo}>
              <Text style={styles.customerName}>{order.tenNguoiNhan}</Text>
              <Text style={styles.customerPhone}>{order.sdtNguoiNhan}</Text>
              <Text style={styles.customerAddress}>{order.diaChiNhan}</Text>
            </View>
            <Pressable style={styles.callBtn} onPress={handleCallCustomer}>
              <Ionicons name="call" size={18} color="#FFFFFF" />
            </Pressable>
          </View>

          <View style={styles.divider} />

          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Phương thức:</Text>
            <View style={styles.pillRow}>
              <Ionicons
                name={isPickup ? 'storefront-outline' : 'bicycle-outline'}
                size={14}
                color={isPickup ? '#087F45' : '#2563EB'}
              />
              <Text style={[styles.pillText, { color: isPickup ? '#087F45' : '#2563EB' }]}>
                {isPickup ? 'Khách tự đến lấy (Store Pickup)' : 'Giao hàng tận nơi (Delivery)'}
              </Text>
            </View>
          </View>

          {order.ghiChu ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteLabel}>Ghi chú từ khách:</Text>
              <Text style={styles.noteText}>{order.ghiChu}</Text>
            </View>
          ) : null}
        </View>

        {/* 3. Items List */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Sản phẩm cần chuẩn bị ({items.length})</Text>
          <View style={styles.itemList}>
            {items.map((item) => {
              const exp = item.hanSuDung ? expiryTag(item.hanSuDung) : null;
              return (
                <View key={item.maChiTietDonHang} style={styles.itemRow}>
                  {item.hinhAnhSnapshot ? (
                    <RemoteImage src={item.hinhAnhSnapshot} style={styles.itemThumb} />
                  ) : (
                    <View style={styles.itemThumbPlaceholder}>
                      <Ionicons name="cube-outline" size={20} color={colors.textLight} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.itemName} numberOfLines={2}>
                      {item.tenSanPhamSnapshot}
                    </Text>
                    {exp && (
                      <View style={styles.expiryPill}>
                        <Ionicons name="time-outline" size={12} color="#D97706" />
                        <Text style={styles.expiryText}>HSD: {formatApiDateTime(item.hanSuDung)}</Text>
                      </View>
                    )}
                    <Text style={styles.itemPrice}>
                      {money(item.donGia)} × {item.soLuong}
                    </Text>
                  </View>
                  <Text style={styles.itemTotal}>{money(item.thanhTien)}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* 4. Financial breakdown */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Chi tiết thanh toán</Text>
          <View style={styles.calcRow}>
            <Text style={styles.calcLabel}>Tiền hàng</Text>
            <Text style={styles.calcValue}>{money(order.tienHang)}</Text>
          </View>
          {order.phiVanChuyen > 0 && (
            <View style={styles.calcRow}>
              <Text style={styles.calcLabel}>Phí vận chuyển</Text>
              <Text style={styles.calcValue}>{money(order.phiVanChuyen)}</Text>
            </View>
          )}
          {order.giamGia > 0 && (
            <View style={styles.calcRow}>
              <Text style={styles.calcLabel}>Giảm giá khuyến mãi</Text>
              <Text style={[styles.calcValue, { color: colors.danger }]}>-{money(order.giamGia)}</Text>
            </View>
          )}
          <View style={styles.divider} />
          <View style={styles.calcRow}>
            <Text style={styles.totalLabel}>Tổng tiền</Text>
            <Text style={styles.totalValue}>{money(order.tongTien)}</Text>
          </View>
          <View style={styles.paymentStatusRow}>
            <Ionicons name="card-outline" size={14} color="#087F45" />
            <Text style={styles.paymentStatusText}>
              Trạng thái thanh toán: {order.trangThaiThanhToan}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* 5. Sticky Bottom Action Controls */}
      <View style={styles.bottomBar}>
        {order.trangThaiDonHang === 'PENDING_CONFIRMATION' && (
          <View style={styles.actionBtnRow}>
            <Pressable
              style={[styles.btn, styles.btnCancel]}
              onPress={() => handleUpdateStatus('CANCELLED', 'Hủy đơn hàng')}
            >
              <Text style={styles.btnCancelText}>Từ chối</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnConfirm]}
              onPress={() => handleUpdateStatus('CONFIRMED', 'Đã xác nhận')}
            >
              <Ionicons name="checkmark-sharp" size={18} color="#FFFFFF" />
              <Text style={styles.btnConfirmText}>Xác nhận đơn ngay</Text>
            </Pressable>
          </View>
        )}

        {order.trangThaiDonHang === 'CONFIRMED' && (
          <Pressable
            style={[styles.btn, styles.btnConfirm, { width: '100%' }]}
            onPress={() => handleUpdateStatus('PREPARING', 'Đang chuẩn bị')}
          >
            <Ionicons name="cube-outline" size={18} color="#FFFFFF" />
            <Text style={styles.btnConfirmText}>Bắt đầu đóng gói hàng</Text>
          </Pressable>
        )}

        {order.trangThaiDonHang === 'PREPARING' && (
          <Pressable
            style={[styles.btn, styles.btnConfirm, { width: '100%' }]}
            onPress={() => handleUpdateStatus('READY_FOR_PICKUP', 'Sẵn sàng giao/lấy hàng')}
          >
            <Ionicons name="checkbox-outline" size={18} color="#FFFFFF" />
            <Text style={styles.btnConfirmText}>Đã đóng gói xong · Sẵn sàng</Text>
          </Pressable>
        )}

        {order.trangThaiDonHang === 'READY_FOR_PICKUP' && isPickup && (
          <Pressable
            style={[styles.btn, styles.btnQr, { width: '100%' }]}
            onPress={() => router.push('/pickup/scan')}
          >
            <Ionicons name="qr-code" size={18} color="#FFFFFF" />
            <Text style={styles.btnQrText}>Quét mã xác nhận nhận hàng</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 90,
  },
  statusBanner: {
    backgroundColor: '#DCFCE7',
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: '#86EFAC',
    gap: 8,
  },
  statusBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: '#087F45',
  },
  statusSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#166534',
  },
  orderDate: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#166534',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  cardHeading: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  customerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  customerInfo: {
    flex: 1,
    gap: 2,
  },
  customerName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  customerPhone: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primary,
  },
  customerAddress: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#087F45',
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
  },
  noteBox: {
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: radius.md,
    gap: 4,
  },
  noteLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  noteText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
  },
  itemList: {
    gap: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  itemThumb: {
    width: 50,
    height: 50,
    borderRadius: radius.md,
  },
  itemThumbPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: radius.md,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  expiryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    alignSelf: 'flex-start',
  },
  expiryText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: '#B45309',
  },
  itemPrice: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  itemTotal: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  calcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  calcLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  calcValue: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  totalLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  totalValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.primary,
  },
  paymentStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    padding: 8,
    borderRadius: radius.md,
    marginTop: 4,
  },
  paymentStatusText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#087F45',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 4,
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: radius.lg,
  },
  btnConfirm: {
    flex: 2,
    backgroundColor: colors.primary,
  },
  btnConfirmText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  btnCancel: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  btnCancelText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.danger,
  },
  btnQr: {
    backgroundColor: '#2563EB',
  },
  btnQrText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});

