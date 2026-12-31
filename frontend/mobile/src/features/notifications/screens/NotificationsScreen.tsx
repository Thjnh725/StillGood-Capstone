import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSessionStore } from '@/core/auth/sessionStore';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { ErrorView, LoadingView } from '@/shared/ui/StateViews';

import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '../hooks/useNotifications';
import type { NotificationItem } from '../types';

function timeAgo(iso: string): string {
  const when = new Date(iso.endsWith('Z') ? iso : `${iso}Z`).getTime();
  if (!when) return '';
  const diff = Math.max(0, Date.now() - when);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ngày trước`;
  return new Date(when).toLocaleDateString('vi-VN');
}

type IconInfo = {
  name: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  bg: string;
};

function getNotificationIcon(loai: string): IconInfo {
  const upper = loai.toUpperCase();
  if (upper.includes('THANH_CONG') || upper.includes('DA_GIAO')) {
    return { name: 'checkmark-circle', color: '#16A34A', bg: '#DCFCE7' };
  }
  if (upper.includes('DANG_GIAO') || upper.includes('SAP_GIAO')) {
    return { name: 'bicycle', color: '#0284C7', bg: '#E0F2FE' };
  }
  if (upper.includes('CHUAN_BI') || upper.includes('XAC_NHAN')) {
    return { name: 'cube', color: '#D97706', bg: '#FEF3C7' };
  }
  if (upper.includes('UU_DAI') || upper.includes('DEAL') || upper.includes('GIAM')) {
    return { name: 'flame', color: '#DC2626', bg: '#FEE2E2' };
  }
  if (upper.includes('KHIEU_NAI') || upper.includes('HOAN')) {
    return { name: 'alert-circle', color: '#9333EA', bg: '#F3E8FF' };
  }
  return { name: 'notifications', color: colors.primary, bg: '#ECFDF5' };
}

export function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useSessionStore((s) => s.session);

  const notificationsQuery = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const items = notificationsQuery.data?.items ?? [];
  const unread = notificationsQuery.data?.unread ?? 0;

  if (!session) {
    return (
      <View style={styles.root}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 14) }]}>
          <Pressable
            style={styles.backBtn}
            onPress={() => router.back()}
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle}>Thông báo</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.centerContainer}>
          <View style={styles.emptyCircle}>
            <Ionicons name="lock-closed-outline" size={44} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>Chưa đăng nhập</Text>
          <Text style={styles.emptyDesc}>
            Vui lòng đăng nhập để xem thông báo đơn hàng và các ưu đãi dành riêng cho bạn.
          </Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => router.push('/login')}
          >
            <Text style={styles.primaryBtnText}>Đăng nhập ngay</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const handlePressItem = (item: NotificationItem) => {
    if (!item.daDoc) {
      markRead.mutate(item.id);
    }
    const orderId = Number(item.duLieu?.maDonHang);
    if (orderId) {
      router.push({
        pathname: '/orders/[id]',
        params: { id: String(orderId) },
      });
    }
  };

  return (
    <View style={styles.root}>
      {/* Branded Green Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 14) }]}>
        <Pressable
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Quay lại"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </Pressable>

        <Text style={styles.headerTitle}>Thông báo</Text>

        {unread > 0 ? (
          <Pressable
            style={styles.readAllBtn}
            onPress={() => markAllRead.mutate()}
            disabled={markAllRead.isPending}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.readAllText}>Đọc tất cả</Text>
          </Pressable>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Content */}
      {notificationsQuery.isLoading ? (
        <LoadingView message="Đang tải thông báo…" />
      ) : notificationsQuery.isError ? (
        <ErrorView
          error={notificationsQuery.error}
          onRetry={() => void notificationsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.centerContainer}
          refreshControl={
            <RefreshControl
              refreshing={notificationsQuery.isRefetching}
              onRefresh={() => void notificationsQuery.refetch()}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.emptyCircle}>
            <Ionicons name="notifications-off-outline" size={44} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
          <Text style={styles.emptyDesc}>
            Bạn sẽ nhận được thông báo khi có cập nhật về đơn hàng, hoàn tiền hoặc các chương trình ưu đãi mới.
          </Text>
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.listContainer,
            { paddingBottom: insets.bottom + 20 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={notificationsQuery.isRefetching}
              onRefresh={() => void notificationsQuery.refetch()}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.cardList}>
            {items.map((item, index) => {
              const icon = getNotificationIcon(item.loai);
              const isLast = index === items.length - 1;

              return (
                <Pressable
                  key={item.id}
                  style={({ pressed }) => [
                    styles.itemCard,
                    !item.daDoc && styles.itemCardUnread,
                    pressed && styles.itemCardPressed,
                    !isLast && styles.itemBorderBottom,
                  ]}
                  onPress={() => handlePressItem(item)}
                >
                  <View style={[styles.iconWrapper, { backgroundColor: icon.bg }]}>
                    <Ionicons name={icon.name} size={20} color={icon.color} />
                  </View>

                  <View style={styles.itemContent}>
                    <View style={styles.itemHeaderRow}>
                      <Text
                        numberOfLines={1}
                        style={[styles.itemTitle, !item.daDoc && styles.itemTitleUnread]}
                      >
                        {item.tieuDe}
                      </Text>
                      {!item.daDoc && <View style={styles.unreadDot} />}
                    </View>

                    <Text style={styles.itemBody} numberOfLines={3}>
                      {item.noiDung}
                    </Text>

                    <View style={styles.itemFooterRow}>
                      <Text style={styles.itemTime}>{timeAgo(item.thoiGianTao)}</Text>
                      {item.duLieu?.maDonHang ? (
                        <View style={styles.orderPill}>
                          <Text style={styles.orderPillText}>
                            Xem đơn #{String(item.duLieu.maDonHang)}
                          </Text>
                          <Ionicons name="chevron-forward" size={11} color={colors.primary} />
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: '#FFFFFF',
  },
  readAllBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: radius.pill,
  },
  readAllText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#FFFFFF',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  primaryBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  listContainer: {
    padding: 12,
  },
  cardList: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  itemCard: {
    flexDirection: 'row',
    padding: 14,
    gap: 12,
    backgroundColor: colors.surface,
  },
  itemCardUnread: {
    backgroundColor: '#F0FDF4',
  },
  itemCardPressed: {
    opacity: 0.75,
  },
  itemBorderBottom: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  iconWrapper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  itemContent: {
    flex: 1,
    gap: 4,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitle: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text,
  },
  itemTitleUnread: {
    fontFamily: fonts.bold,
    color: '#064E3B',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  itemBody: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 18,
  },
  itemFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  itemTime: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  orderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  orderPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 10.5,
    color: colors.primary,
  },
});
