import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { RequireBuyer } from '@/shared/ui/RequireLogin';
import { Screen } from '@/shared/ui/Screen';
import { ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { formatApiDate, formatApiDateTime } from '@/shared/utils/datetime';
import { money } from '@/shared/utils/format';

import { useOrderDetail } from '../hooks/useOrders';
import { PickupCode } from '../components/PickupCode';
import { paymentLabel, statusLabel } from '../mappers/orderMappers';

function Content({ orderId }: { orderId: number }) {
  const query = useOrderDetail(orderId);
  if (query.isLoading) return <LoadingView message="Đang tải chi tiết đơn hàng…" />;
  if (query.isError || !query.data) return <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  const { order, lines, history, storeAddress, storeHotline } = query.data;

  const isDelivered = order.receiveType === 'DELIVERY';

  return (
    <Screen>
      <View style={styles.container}>
        {/* 1. Header Status Card */}
        <View style={styles.statusCard}>
          <View style={styles.statusTopRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.orderIdTitle}>Đơn hàng #{order.id}</Text>
              <Text style={styles.orderedAtText}>Đặt lúc: {formatApiDateTime(order.orderedAt)}</Text>
            </View>
            <View style={styles.statusBadge}>
              <Ionicons name="time" size={12} color={colors.primary} />
              <Text style={styles.statusBadgeText}>{statusLabel(order.status)}</Text>
            </View>
          </View>

          <View style={styles.paymentStatusRow}>
            <Ionicons name="card-outline" size={15} color={colors.textMuted} />
            <Text style={styles.paymentStatusText}>Trạng thái thanh toán: <Text style={styles.boldText}>{paymentLabel(order.paymentStatus)}</Text></Text>
          </View>

          {order.pickupDeadline ? (
            <View style={styles.pickupAlert}>
              <Ionicons name="alert-circle" size={14} color="#D97706" />
              <Text style={styles.pickupAlertText}>
                Hạn chót nhận hàng tại cửa hàng: {formatApiDateTime(order.pickupDeadline)}
              </Text>
            </View>
          ) : null}
        </View>

        {!isDelivered && order.status === 'READY_FOR_PICKUP' && order.pickupCode ? (
          <PickupCode orderId={order.id} code={order.pickupCode} />
        ) : null}

        {/* 2. Delivery & Store Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name={isDelivered ? 'location-outline' : 'storefront-outline'} size={18} color={colors.primary} />
            <Text style={styles.cardSectionHeading}>
              {isDelivered ? 'Địa chỉ giao hàng' : 'Nhận tại cửa hàng'}
            </Text>
          </View>

          {isDelivered ? (
            <View style={styles.infoBlock}>
              <Text style={styles.receiverBold}>{order.receiverName} · {order.receiverPhone}</Text>
              <Text style={styles.addressText}>{order.address}</Text>
            </View>
          ) : (
            <View style={styles.infoBlock}>
              <Text style={styles.receiverBold}>{order.storeName}</Text>
              {storeAddress ? <Text style={styles.addressText}>{storeAddress}</Text> : null}
              {storeHotline ? <Text style={styles.addressText}>Hotline hỗ trợ: {storeHotline}</Text> : null}
            </View>
          )}
        </View>

        {/* 3. Products List Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="basket-outline" size={18} color={colors.primary} />
            <Text style={styles.cardSectionHeading}>Danh sách sản phẩm ({lines.length})</Text>
          </View>

          <View style={{ gap: 12, marginTop: 4 }}>
            {lines.map((l) => (
              <View key={l.id} style={styles.productLine}>
                <RemoteImage src={l.image} style={styles.productThumb} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text numberOfLines={2} style={styles.productName}>{l.name}</Text>
                  <Text style={styles.productExpiry}>HSD: {formatApiDate(l.expiry)}</Text>
                  <View style={styles.productQtyPrice}>
                    <Text style={styles.productUnitPrice}>{money(l.unitPrice)}</Text>
                    <Text style={styles.productQty}>× {l.quantity}</Text>
                  </View>
                </View>
                <Text style={styles.productLineTotal}>{money(l.lineTotal)}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* 4. Payment Breakdown Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="receipt-outline" size={18} color={colors.primary} />
            <Text style={styles.cardSectionHeading}>Chi tiết thanh toán</Text>
          </View>

          <View style={{ gap: 8, marginTop: 4 }}>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Tổng tiền hàng</Text>
              <Text style={styles.breakdownValue}>{money(order.goodsAmount)}</Text>
            </View>

            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Phí vận chuyển</Text>
              <Text style={styles.breakdownValue}>{money(order.shippingFee)}</Text>
            </View>

            {order.discount > 0 ? (
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Voucher giảm giá</Text>
                <Text style={[styles.breakdownValue, { color: colors.danger }]}>−{money(order.discount)}</Text>
              </View>
            ) : null}

            <View style={styles.divider} />

            <View style={styles.breakdownRow}>
              <Text style={styles.totalBoldLabel}>Tổng thanh toán</Text>
              <Text style={styles.totalBoldValue}>{money(order.total)}</Text>
            </View>
          </View>
        </View>

        {/* 5. Tracking Timeline History Card */}
        {history.length > 0 ? (
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="git-commit-outline" size={18} color={colors.primary} />
              <Text style={styles.cardSectionHeading}>Lịch sử xử lý đơn</Text>
            </View>

            <View style={styles.timeline}>
              {history.map((h, i) => (
                <View key={`${h.at}-${i}`} style={styles.timelineItem}>
                  <View style={styles.timelineDot} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.timelineStatus}>{statusLabel(h.to)}</Text>
                    <Text style={styles.timelineTime}>{formatApiDateTime(h.at)}</Text>
                    {h.note ? <Text style={styles.timelineNote}>{h.note}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

export function OrderDetailScreen({ orderId }: { orderId: number }) {
  return (
    <RequireBuyer>
      <Content orderId={orderId} />
    </RequireBuyer>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingBottom: 24,
  },
  statusCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  orderIdTitle: {
    fontFamily: fonts.black,
    fontSize: 18,
    color: colors.text,
  },
  orderedAtText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  statusBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
  },
  paymentStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
  },
  paymentStatusText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  boldText: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  pickupAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: radius.sm,
    marginTop: 4,
  },
  pickupAlertText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#92400E',
    flex: 1,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cardSectionHeading: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  infoBlock: {
    gap: 4,
  },
  receiverBold: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  addressText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  productLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  productThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.sm,
    backgroundColor: '#F3F5F4',
  },
  productName: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.text,
    lineHeight: 16,
  },
  productExpiry: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  productQtyPrice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  productUnitPrice: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.price,
  },
  productQty: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  productLineTotal: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  breakdownValue: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  totalBoldLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  totalBoldValue: {
    fontFamily: fonts.black,
    fontSize: 16,
    color: colors.price,
  },
  timeline: {
    gap: 12,
    paddingLeft: 4,
    marginTop: 4,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    marginTop: 4,
  },
  timelineStatus: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.text,
  },
  timelineTime: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textLight,
  },
  timelineNote: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
});
