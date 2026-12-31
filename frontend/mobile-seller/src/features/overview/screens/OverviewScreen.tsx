import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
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
import { useSellerStore } from '@/core/store/sellerStore';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { LoadingView } from '@/shared/ui/StateViews';
import { money } from '@/shared/utils/format';

import { useDashboard } from '../hooks/useDashboard';

export function OverviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useSessionStore((s) => s.session);
  const { stores, activeStore, activeStoreId, setActiveStoreId } = useSellerStore();
  const dashboardQuery = useDashboard(activeStoreId);

  const [storeDropdownOpen, setStoreDropdownOpen] = useState(false);

  const data = dashboardQuery.data;
  const refreshing = dashboardQuery.isRefetching;

  const onRefresh = () => {
    void dashboardQuery.refetch();
  };

  return (
    <View style={styles.screen}>
      {/* 1. Header with Store Selector */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 12) }]}>
        <View style={styles.headerLeft}>
          <Pressable
            style={styles.storeSelector}
            onPress={() => setStoreDropdownOpen(!storeDropdownOpen)}
          >
            <View style={styles.storeIconWrap}>
              <Ionicons name="storefront" size={18} color="#087F45" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.storeTitle} numberOfLines={1}>
                {activeStore?.tenCuaHang || 'Chưa chọn cửa hàng'}
              </Text>
              <Text style={styles.storeSub}>
                {activeStore?.diaChi || 'Cửa hàng đối tác StillGood'}
              </Text>
            </View>
            {stores.length > 1 && (
              <Ionicons
                name={storeDropdownOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textLight}
              />
            )}
          </Pressable>
        </View>

        {/* Scan QR quick launcher */}
        <Pressable
          style={styles.scanBtn}
          onPress={() => router.push('/pickup/scan')}
          accessibilityRole="button"
          accessibilityLabel="Quét mã QR nhận hàng"
        >
          <Ionicons name="qr-code" size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Store Dropdown if multiple */}
      {storeDropdownOpen && stores.length > 1 && (
        <View style={styles.dropdownCard}>
          <Text style={styles.dropdownHeading}>Chọn cửa hàng quản lý:</Text>
          {stores.map((s) => (
            <Pressable
              key={s.maCuaHang}
              style={[
                styles.dropdownItem,
                s.maCuaHang === activeStoreId && styles.dropdownItemActive,
              ]}
              onPress={() => {
                setActiveStoreId(s.maCuaHang);
                setStoreDropdownOpen(false);
              }}
            >
              <Ionicons
                name={s.maCuaHang === activeStoreId ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={s.maCuaHang === activeStoreId ? colors.primary : colors.textLight}
              />
              <Text
                style={[
                  styles.dropdownText,
                  s.maCuaHang === activeStoreId && styles.dropdownTextActive,
                ]}
              >
                {s.tenCuaHang}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Welcome Greeting */}
        <View style={styles.greetingRow}>
          <Text style={styles.greetingTitle}>
            Xin chào, {session?.fullName || 'Người bán'}! 👋
          </Text>
          <Text style={styles.greetingSub}>
            Hôm nay cửa hàng có những cơ hội giải cứu thực phẩm mới.
          </Text>
        </View>

        {/* 2. KPI Cards 2x2 Grid */}
        <View style={styles.kpiGrid}>
          {/* Card 1: Doanh thu hoàn tất */}
          <View style={[styles.kpiCard, { borderLeftColor: colors.primary }]}>
            <View style={styles.kpiHeader}>
              <Text style={styles.kpiLabel}>DOANH THU</Text>
              <View style={[styles.kpiIconBox, { backgroundColor: '#DCFCE7' }]}>
                <Ionicons name="cash" size={16} color="#087F45" />
              </View>
            </View>
            <Text style={styles.kpiValue}>
              {money(data?.completedRevenue ?? 0)}
            </Text>
            <Text style={styles.kpiTrend}>
              {data?.trendLabel || 'Tổng doanh thu thực tế'}
            </Text>
          </View>

          {/* Card 2: Đơn cần xử lý */}
          <Pressable
            style={[styles.kpiCard, { borderLeftColor: '#F59E0B' }]}
            onPress={() => router.push('/(tabs)/orders')}
          >
            <View style={styles.kpiHeader}>
              <Text style={styles.kpiLabel}>CHỜ XỬ LÝ</Text>
              <View style={[styles.kpiIconBox, { backgroundColor: '#FEF3C7' }]}>
                <Ionicons name="time" size={16} color="#D97706" />
              </View>
            </View>
            <Text style={[styles.kpiValue, { color: '#D97706' }]}>
              {data?.pending ?? 0}
            </Text>
            <Text style={styles.kpiTrend}>Đơn mới cần chuẩn bị</Text>
          </Pressable>

          {/* Card 3: Tổng đơn */}
          <View style={[styles.kpiCard, { borderLeftColor: '#3B82F6' }]}>
            <View style={styles.kpiHeader}>
              <Text style={styles.kpiLabel}>TỔNG ĐƠN</Text>
              <View style={[styles.kpiIconBox, { backgroundColor: '#DBEAFE' }]}>
                <Ionicons name="receipt" size={16} color="#2563EB" />
              </View>
            </View>
            <Text style={styles.kpiValue}>{data?.orders ?? 0}</Text>
            <Text style={styles.kpiTrend}>Đơn hàng ghi nhận</Text>
          </View>

          {/* Card 4: Cận hạn cần cứu */}
          <Pressable
            style={[styles.kpiCard, { borderLeftColor: '#EF4444' }]}
            onPress={() => router.push('/(tabs)/products')}
          >
            <View style={styles.kpiHeader}>
              <Text style={styles.kpiLabel}>LÔ CẬN HẠN</Text>
              <View style={[styles.kpiIconBox, { backgroundColor: '#FEE2E2' }]}>
                <Ionicons name="flame" size={16} color="#DC2626" />
              </View>
            </View>
            <Text style={[styles.kpiValue, { color: '#DC2626' }]}>
              {data?.expiringUnits ?? 0}
            </Text>
            <Text style={styles.kpiTrend}>Sản phẩm cần xả kho</Text>
          </Pressable>
        </View>

        {/* 3. Near-Expiry Alert Card */}
        {data?.expiryBuckets && (data.expiryBuckets.within3 > 0 || data.expiryBuckets.within7 > 0) && (
          <View style={styles.alertCard}>
            <View style={styles.alertHeader}>
              <Ionicons name="warning" size={20} color="#D97706" />
              <Text style={styles.alertTitle}>Cảnh báo hạn dùng cần lưu ý!</Text>
            </View>
            <Text style={styles.alertDesc}>
              Hiện có <Text style={{ fontFamily: fonts.bold }}>{data.expiryBuckets.within3} sản phẩm</Text> sẽ hết hạn trong 3 ngày tới và <Text style={{ fontFamily: fonts.bold }}>{data.expiryBuckets.within7} sản phẩm</Text> hết hạn trong 7 ngày tới. Hãy cân nhắc điều chỉnh mức giảm giá sâu hơn để đẩy nhanh tốc độ giải cứu.
            </Text>
            <Pressable
              style={styles.alertBtn}
              onPress={() => router.push('/(tabs)/products')}
            >
              <Text style={styles.alertBtnText}>Điều chỉnh giá ngay</Text>
              <Ionicons name="arrow-forward" size={14} color="#087F45" />
            </Pressable>
          </View>
        )}

        {/* 4. Quick Actions Panel */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Thao tác nhanh</Text>
        </View>

        <View style={styles.actionsGrid}>
          <Pressable
            style={styles.actionItem}
            onPress={() => router.push('/pickup/scan')}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#DCFCE7' }]}>
              <Ionicons name="qr-code" size={22} color="#087F45" />
            </View>
            <Text style={styles.actionLabel}>Quét nhận hàng</Text>
            <Text style={styles.actionSub}>Đối soát mã QR</Text>
          </Pressable>

          <Pressable
            style={styles.actionItem}
            onPress={() => router.push('/product/create')}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#E0E7FF' }]}>
              <Ionicons name="add-circle" size={22} color="#4F46E5" />
            </View>
            <Text style={styles.actionLabel}>Thêm sản phẩm</Text>
            <Text style={styles.actionSub}>Đăng mặt hàng mới</Text>
          </Pressable>

          <Pressable
            style={styles.actionItem}
            onPress={() => router.push('/(tabs)/orders')}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="file-tray-full" size={22} color="#D97706" />
            </View>
            <Text style={styles.actionLabel}>Duyệt đơn</Text>
            <Text style={styles.actionSub}>Chuẩn bị hàng</Text>
          </Pressable>

          <Pressable
            style={styles.actionItem}
            onPress={() => router.push('/(tabs)/store')}
          >
            <View style={[styles.actionIconCircle, { backgroundColor: '#FCE7F3' }]}>
              <Ionicons name="wallet" size={22} color="#DB2777" />
            </View>
            <Text style={styles.actionLabel}>Ví người bán</Text>
            <Text style={styles.actionSub}>Doanh thu & Rút tiền</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  headerLeft: {
    flex: 1,
  },
  storeSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  storeIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  storeSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  scanBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 4,
  },
  dropdownCard: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  dropdownHeading: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.md,
  },
  dropdownItemActive: {
    backgroundColor: '#F0FDF4',
  },
  dropdownText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  dropdownTextActive: {
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  greetingRow: {
    gap: 4,
  },
  greetingTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  greetingSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  kpiCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: 14,
    borderLeftWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 6,
  },
  kpiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 10,
    color: colors.textLight,
    letterSpacing: 0.5,
  },
  kpiIconBox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  kpiTrend: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  alertCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 8,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  alertTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#B45309',
  },
  alertDesc: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 18,
  },
  alertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 4,
  },
  alertBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#087F45',
  },
  sectionHeader: {
    marginTop: 6,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionItem: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 4,
  },
  actionIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  actionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  actionSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
});

