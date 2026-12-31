import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { EmptyView, LoadingView } from '@/shared/ui/StateViews';
import { formatApiDateTime } from '@/shared/utils/datetime';
import { money } from '@/shared/utils/format';

import { useSellerOrders, useUpdateOrderStatus, type SellerOrder } from '../hooks/useOrders';

const FILTER_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING', label: 'Chờ duyệt' },
  { key: 'PREPARING', label: 'Đang chuẩn bị' },
  { key: 'PICKUP', label: 'Chờ giao/lấy' },
  { key: 'COMPLETED', label: 'Hoàn tất' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

function statusColor(status: string) {
  switch (status) {
    case 'PENDING_CONFIRMATION':
      return { bg: '#FEF3C7', text: '#D97706', label: 'Chờ xác nhận' };
    case 'CONFIRMED':
      return { bg: '#DBEAFE', text: '#2563EB', label: 'Đã xác nhận' };
    case 'PREPARING':
      return { bg: '#EDE9FE', text: '#7C3AED', label: 'Đang chuẩn bị' };
    case 'READY_FOR_PICKUP':
      return { bg: '#E0F2FE', text: '#0284C7', label: 'Sẵn sàng lấy hàng' };
    case 'SHIPPING':
      return { bg: '#CFFAFE', text: '#0891B2', label: 'Đang giao hàng' };
    case 'COMPLETED':
      return { bg: '#DCFCE7', text: '#087F45', label: 'Hoàn tất' };
    case 'CANCELLED':
      return { bg: '#FEE2E2', text: '#DC2626', label: 'Đã hủy' };
    default:
      return { bg: '#F1F5F9', text: colors.textMuted, label: status };
  }
}

export function OrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [selectedFilter, setSelectedFilter] = useState('ALL');

  const { data: orders = [], isLoading, isRefetching, refetch } = useSellerOrders();
  const updateStatusMutation = useUpdateOrderStatus();

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (selectedFilter === 'ALL') return true;
      if (selectedFilter === 'PENDING') return o.trangThaiDonHang === 'PENDING_CONFIRMATION';
      if (selectedFilter === 'PREPARING')
        return o.trangThaiDonHang === 'CONFIRMED' || o.trangThaiDonHang === 'PREPARING';
      if (selectedFilter === 'PICKUP')
        return o.trangThaiDonHang === 'READY_FOR_PICKUP' || o.trangThaiDonHang === 'SHIPPING';
      if (selectedFilter === 'COMPLETED') return o.trangThaiDonHang === 'COMPLETED';
      if (selectedFilter === 'CANCELLED') return o.trangThaiDonHang === 'CANCELLED';
      return true;
    });
  }, [orders, selectedFilter]);

  const handleConfirmOrder = (order: SellerOrder) => {
    Alert.alert(
      'Xác nhận đơn hàng',
      `Bạn có muốn xác nhận đơn hàng #${order.maDonHang} của ${order.tenNguoiNhan}?`,
      [
        { text: 'Đóng', style: 'cancel' },
        {
          text: 'Xác nhận ngay',
          onPress: () => {
            updateStatusMutation.mutate({
              orderId: order.maDonHang,
              status: 'CONFIRMED',
              note: 'Cửa hàng đã xác nhận đơn',
            });
          },
        },
      ],
    );
  };

  const handleStartPreparing = (order: SellerOrder) => {
    updateStatusMutation.mutate({
      orderId: order.maDonHang,
      status: 'PREPARING',
      note: 'Cửa hàng đang đóng gói sản phẩm',
    });
  };

  const handleReadyForPickup = (order: SellerOrder) => {
    const nextStatus = order.loaiNhanHang === 'STORE_PICKUP' ? 'READY_FOR_PICKUP' : 'READY_FOR_PICKUP';
    updateStatusMutation.mutate({
      orderId: order.maDonHang,
      status: nextStatus,
      note: 'Hàng đã đóng gói xong, sẵn sàng để khách/shipper đến nhận',
    });
  };

  const handleCancelOrder = (order: SellerOrder) => {
    Alert.prompt
      ? Alert.prompt(
          'Hủy đơn hàng',
          'Vui lòng nhập lý do từ chối đơn hàng:',
          (reason) => {
            if (reason?.trim()) {
              updateStatusMutation.mutate({
                orderId: order.maDonHang,
                status: 'CANCELLED',
                note: reason.trim(),
              });
            }
          },
          'plain-text',
          'Hết hàng',
        )
      : Alert.alert(
          'Từ chối đơn hàng',
          `Bạn có chắc muốn từ chối đơn #${order.maDonHang}?`,
          [
            { text: 'Quay lại', style: 'cancel' },
            {
              text: 'Xác nhận từ chối',
              style: 'destructive',
              onPress: () => {
                updateStatusMutation.mutate({
                  orderId: order.maDonHang,
                  status: 'CANCELLED',
                  note: 'Cửa hàng báo hết hàng hoặc tạm đóng',
                });
              },
            },
          ],
        );
  };

  return (
    <View style={styles.screen}>
      {/* Top Header */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top + 8, 12) }]}>
        <Text style={styles.title}>Quản lý Đơn hàng</Text>
        <Pressable
          style={styles.scanPill}
          onPress={() => router.push('/pickup/scan')}
        >
          <Ionicons name="qr-code-outline" size={16} color="#087F45" />
          <Text style={styles.scanPillText}>Quét nhận</Text>
        </Pressable>
      </View>

      {/* Filter Tabs */}
      <View style={styles.tabScrollWrap}>
        <FlatList
          horizontal
          data={FILTER_TABS}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterList}
          renderItem={({ item }) => {
            const active = selectedFilter === item.key;
            return (
              <Pressable
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setSelectedFilter(item.key)}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      {/* Orders List */}
      {isLoading ? (
        <LoadingView message="Đang tải danh sách đơn hàng..." />
      ) : filteredOrders.length === 0 ? (
        <EmptyView
          title="Không có đơn hàng nào"
          text="Chưa có đơn hàng nào thuộc trạng thái này."
        />
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => String(item.maDonHang)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
          }
          renderItem={({ item }) => {
            const st = statusColor(item.trangThaiDonHang);
            const isPickup = item.loaiNhanHang === 'STORE_PICKUP';

            return (
              <Pressable
                style={styles.orderCard}
                onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(item.maDonHang) } })}
              >
                {/* Header row */}
                <View style={styles.cardHeader}>
                  <View style={styles.codeRow}>
                    <Text style={styles.orderCode}>#{item.maDonHang}</Text>
                    <View style={[styles.typeBadge, isPickup ? styles.pickupBadge : styles.deliveryBadge]}>
                      <Ionicons
                        name={isPickup ? 'storefront-outline' : 'bicycle-outline'}
                        size={12}
                        color={isPickup ? '#087F45' : '#2563EB'}
                      />
                      <Text style={[styles.typeBadgeText, isPickup ? styles.pickupText : styles.deliveryText]}>
                        {isPickup ? 'Nhận tại shop' : 'Giao hàng'}
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.statusText, { color: st.text }]}>{st.label}</Text>
                  </View>
                </View>

                {/* Customer and info */}
                <View style={styles.cardBody}>
                  <View style={styles.customerRow}>
                    <Ionicons name="person-circle-outline" size={18} color={colors.textLight} />
                    <Text style={styles.customerName}>{item.tenNguoiNhan}</Text>
                    <Text style={styles.customerPhone}>· {item.sdtNguoiNhan}</Text>
                  </View>

                  <View style={styles.productSnippet}>
                    {item.previewImage ? (
                      <RemoteImage src={item.previewImage} style={styles.thumb} />
                    ) : (
                      <View style={styles.thumbPlaceholder}>
                        <Ionicons name="cube-outline" size={18} color={colors.textLight} />
                      </View>
                    )}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.snippetTitle}>
                        {item.itemCount || 1} món hàng
                      </Text>
                      <Text style={styles.snippetDate}>
                        Đặt lúc: {formatApiDateTime(item.ngayDatHang)}
                      </Text>
                    </View>
                    <Text style={styles.orderTotal}>{money(item.tongTien)}</Text>
                  </View>
                </View>

                {/* Action buttons depending on order state */}
                <View style={styles.cardFooter}>
                  {item.trangThaiDonHang === 'PENDING_CONFIRMATION' && (
                    <View style={styles.btnRow}>
                      <Pressable
                        style={[styles.btnAction, styles.btnReject]}
                        onPress={() => handleCancelOrder(item)}
                      >
                        <Text style={styles.btnRejectText}>Từ chối</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.btnAction, styles.btnPrimary]}
                        onPress={() => handleConfirmOrder(item)}
                      >
                        <Ionicons name="checkmark-sharp" size={16} color="#FFFFFF" />
                        <Text style={styles.btnPrimaryText}>Xác nhận đơn</Text>
                      </Pressable>
                    </View>
                  )}

                  {item.trangThaiDonHang === 'CONFIRMED' && (
                    <Pressable
                      style={[styles.btnAction, styles.btnPrimary, { width: '100%' }]}
                      onPress={() => handleStartPreparing(item)}
                    >
                      <Ionicons name="cube-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.btnPrimaryText}>Bắt đầu đóng gói hàng</Text>
                    </Pressable>
                  )}

                  {item.trangThaiDonHang === 'PREPARING' && (
                    <Pressable
                      style={[styles.btnAction, styles.btnAccent, { width: '100%' }]}
                      onPress={() => handleReadyForPickup(item)}
                    >
                      <Ionicons name="checkbox-outline" size={16} color="#087F45" />
                      <Text style={styles.btnAccentText}>Đã chuẩn bị xong · Chờ lấy hàng</Text>
                    </Pressable>
                  )}

                  {(item.trangThaiDonHang === 'READY_FOR_PICKUP' || item.trangThaiDonHang === 'SHIPPING') && (
                    <Pressable
                      style={[styles.btnAction, styles.btnSecondary, { width: '100%' }]}
                      onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(item.maDonHang) } })}
                    >
                      <Ionicons name="eye-outline" size={16} color={colors.primary} />
                      <Text style={styles.btnSecondaryText}>Xem chi tiết & Mã đối soát</Text>
                    </Pressable>
                  )}

                  {(item.trangThaiDonHang === 'COMPLETED' || item.trangThaiDonHang === 'CANCELLED') && (
                    <View style={styles.completedNotice}>
                      <Ionicons
                        name={item.trangThaiDonHang === 'COMPLETED' ? 'checkmark-circle' : 'close-circle'}
                        size={16}
                        color={item.trangThaiDonHang === 'COMPLETED' ? '#087F45' : colors.danger}
                      />
                      <Text
                        style={[
                          styles.completedText,
                          { color: item.trangThaiDonHang === 'COMPLETED' ? '#087F45' : colors.danger },
                        ]}
                      >
                        {item.trangThaiDonHang === 'COMPLETED' ? 'Đơn hàng đã hoàn tất' : 'Đơn hàng đã hủy'}
                      </Text>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  scanPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: '#DCFCE7',
  },
  scanPillText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#087F45',
  },
  tabScrollWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterList: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: '#F1F5F9',
  },
  tabPillActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  tabTextActive: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderCode: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  pickupBadge: {
    backgroundColor: '#DCFCE7',
  },
  pickupText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#087F45',
  },
  deliveryBadge: {
    backgroundColor: '#DBEAFE',
  },
  deliveryText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#2563EB',
  },
  typeBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  statusText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  cardBody: {
    gap: 10,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  customerName: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
  },
  customerPhone: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  productSnippet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    padding: 8,
    borderRadius: radius.md,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
  },
  thumbPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  snippetTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
  },
  snippetDate: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  orderTotal: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.primary,
  },
  cardFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  btnAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  btnPrimary: {
    flex: 2,
    backgroundColor: colors.primary,
  },
  btnPrimaryText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  btnReject: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  btnRejectText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.danger,
  },
  btnAccent: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  btnAccentText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#087F45',
  },
  btnSecondary: {
    backgroundColor: '#F1F5F9',
  },
  btnSecondaryText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  completedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  completedText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
});

