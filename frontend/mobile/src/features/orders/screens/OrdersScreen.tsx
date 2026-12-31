import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { RequireBuyer } from '@/shared/ui/RequireLogin';
import { EmptyView, ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { formatApiDateTime } from '@/shared/utils/datetime';
import { money } from '@/shared/utils/format';

import { useOrderList } from '../hooks/useOrders';
import { paymentLabel, statusLabel } from '../mappers/orderMappers';

type OrderTab = 'all' | 'pending_payment' | 'pending_confirmation' | 'shipping' | 'completed' | 'cancelled';

const tabs: { id: OrderTab; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { id: 'all', label: 'Tất cả', icon: 'list-outline' },
  { id: 'pending_payment', label: 'Chờ thanh toán', icon: 'card-outline' },
  { id: 'pending_confirmation', label: 'Chờ xác nhận', icon: 'time-outline' },
  { id: 'shipping', label: 'Đang vận chuyển', icon: 'bicycle-outline' },
  { id: 'completed', label: 'Hoàn thành', icon: 'checkmark-circle-outline' },
  { id: 'cancelled', label: 'Đã hủy', icon: 'close-circle-outline' },
];

function statusTone(status: string): { fg: string; bg: string; icon: React.ComponentProps<typeof Ionicons>['name'] } {
  if (status === 'PENDING_PAYMENT') return { fg: '#D97706', bg: '#FEF3C7', icon: 'card-outline' };
  if (status === 'PENDING_CONFIRMATION') return { fg: '#D97706', bg: '#FEF3C7', icon: 'time-outline' };
  if (['CONFIRMED', 'PREPARING', 'READY_FOR_DELIVERY', 'READY_FOR_PICKUP', 'SHIPPING'].includes(status)) {
    return { fg: '#0284C7', bg: '#E0F2FE', icon: 'bicycle-outline' };
  }
  if (status === 'COMPLETED') return { fg: colors.primary, bg: colors.primarySoft, icon: 'checkmark-circle' };
  if (status === 'CANCELLED' || status === 'RETURNED') return { fg: colors.danger, bg: colors.dangerSoft, icon: 'close-circle' };
  return { fg: colors.textMuted, bg: colors.surface2, icon: 'help-circle-outline' };
}

function orderHint(status: string): string {
  if (status === 'PENDING_PAYMENT') return 'Vui lòng thanh toán để cửa hàng xác nhận và chuẩn bị đơn.';
  if (status === 'PENDING_CONFIRMATION') return 'Cửa hàng đang kiểm tra và chuẩn bị đơn hàng của bạn.';
  if (status === 'READY_FOR_PICKUP') return 'Đơn đã sẵn sàng — hãy đến cửa hàng để nhận hàng.';
  if (status === 'SHIPPING') return 'Đơn đang trên đường giao đến bạn. Vui lòng để ý điện thoại.';
  if (status === 'COMPLETED') return 'Đơn hàng đã hoàn tất thành công. Cảm ơn bạn đã đồng hành cùng StillGood!';
  if (status === 'CANCELLED') return 'Đơn hàng đã được hủy.';
  return '';
}

function OrdersContent() {
  const [activeTab, setActiveTab] = useState<OrderTab>('all');
  const query = useOrderList();
  const rawOrders = useMemo(() => query.data?.pages.flat() ?? [], [query.data]);

  const orders = useMemo(() => {
    if (activeTab === 'all') return rawOrders;
    if (activeTab === 'pending_payment') return rawOrders.filter((o) => o.status === 'PENDING_PAYMENT');
    if (activeTab === 'pending_confirmation') return rawOrders.filter((o) => o.status === 'PENDING_CONFIRMATION');
    if (activeTab === 'shipping') {
      return rawOrders.filter((o) =>
        ['CONFIRMED', 'PREPARING', 'READY_FOR_DELIVERY', 'READY_FOR_PICKUP', 'SHIPPING'].includes(o.status),
      );
    }
    if (activeTab === 'completed') return rawOrders.filter((o) => o.status === 'COMPLETED');
    if (activeTab === 'cancelled') return rawOrders.filter((o) => o.status === 'CANCELLED');
    return rawOrders;
  }, [rawOrders, activeTab]);

  if (query.isLoading) return <LoadingView message="Đang tải danh sách đơn hàng…" />;
  if (query.isError) return <ErrorView error={query.error} onRetry={() => void query.refetch()} />;

  const tabsHeader = (
    <View style={styles.tabsContainer}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
        {tabs.map((t) => {
          const isActive = t.id === activeTab;
          return (
            <Pressable
              key={t.id}
              onPress={() => setActiveTab(t.id)}
              style={[styles.tabBtn, isActive && styles.tabBtnActive]}
            >
              <Ionicons name={t.icon} size={14} color={isActive ? '#FFFFFF' : colors.textMuted} />
              <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  if (orders.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {tabsHeader}
        <EmptyView
          title="Chưa có đơn hàng nào"
          text={activeTab === 'all' ? 'Các đơn hàng bạn đã đặt sẽ hiển thị tại đây.' : 'Không có đơn hàng nào thuộc trạng thái này.'}
          iconName="receipt-outline"
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {tabsHeader}
      <FlatList
        data={orders}
        keyExtractor={(o) => String(o.id)}
        contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 24 }}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
        onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
        renderItem={({ item }) => {
          const tone = statusTone(item.status);
          const hint = orderHint(item.status);
          return (
            <Link href={{ pathname: '/orders/[id]', params: { id: String(item.id) } }} asChild>
              <Pressable style={styles.orderCard}>
                {/* Header: Store Name + Status Badge */}
                <View style={styles.cardHeader}>
                  <View style={styles.storeLockup}>
                    <Ionicons name="storefront" size={15} color={colors.primary} />
                    <Text numberOfLines={1} style={styles.storeName}>{item.storeName}</Text>
                    <Text style={styles.orderId}>#{item.id}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: tone.bg }]}>
                    <Ionicons name={tone.icon} size={11} color={tone.fg} />
                    <Text style={[styles.statusText, { color: tone.fg }]}>
                      {statusLabel(item.status)}
                    </Text>
                  </View>
                </View>

                {/* Body Item Preview */}
                <View style={styles.itemRow}>
                  <RemoteImage src={item.previewImage} style={styles.itemThumb} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text numberOfLines={2} style={styles.itemName}>
                      {item.previewName}
                    </Text>
                    <Text style={styles.itemCount}>
                      {item.itemCount > 1 ? `và ${item.itemCount - 1} sản phẩm khác` : '1 sản phẩm'}
                    </Text>
                    <Text style={styles.orderedDate}>{formatApiDateTime(item.orderedAt)}</Text>
                  </View>
                </View>

                {/* Hint Sentence if applicable */}
                {hint ? (
                  <View style={styles.hintBox}>
                    <Ionicons name="information-circle-outline" size={13} color={colors.textMuted} />
                    <Text numberOfLines={1} style={styles.hintText}>{hint}</Text>
                  </View>
                ) : null}

                {/* Footer Total & Action */}
                <View style={styles.cardFooter}>
                  <Text style={styles.paymentMethodText}>{paymentLabel(item.paymentStatus)}</Text>
                  <View style={styles.totalLockup}>
                    <Text style={styles.totalLabel}>Tổng đơn:</Text>
                    <Text style={styles.totalAmount}>{money(item.total)}</Text>
                  </View>
                </View>
              </Pressable>
            </Link>
          );
        }}
      />
    </View>
  );
}

export function OrdersScreen() {
  return (
    <RequireBuyer>
      <OrdersContent />
    </RequireBuyer>
  );
}

const styles = StyleSheet.create({
  tabsContainer: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 8,
  },
  tabsScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMuted,
  },
  tabLabelActive: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  orderCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  storeLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  storeName: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
    maxWidth: 160,
  },
  orderId: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: radius.pill,
  },
  statusText: {
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  itemRow: {
    flexDirection: 'row',
    gap: 10,
  },
  itemThumb: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: '#F3F5F4',
  },
  itemName: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  itemCount: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  orderedDate: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
  },
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textMuted,
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  paymentMethodText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  totalLockup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  totalLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  totalAmount: {
    fontFamily: fonts.black,
    fontSize: 15,
    color: colors.price,
  },
});
