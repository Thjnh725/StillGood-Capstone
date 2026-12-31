import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { http } from '@/core/api/httpClient';
import { fixMojibake, useSessionStore } from '@/core/auth/sessionStore';
import { useAddresses } from '@/features/addresses/hooks/useAddresses';
import { useLogout } from '@/features/auth/hooks/useAuth';
import { useNotifications } from '@/features/notifications/hooks/useNotifications';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { Screen } from '@/shared/ui/Screen';
import { StillGoodBrand } from '@/shared/ui/StillGoodBrand';

export function AccountScreen() {
  const router = useRouter();
  const session = useSessionStore((s) => s.session);
  const logout = useLogout();
  const addressesQuery = useAddresses();
  const notifsQuery = useNotifications();
  const unreadNotifs = notifsQuery.data?.unread ?? 0;

  const profileQuery = useQuery({
    queryKey: ['profile'],
    queryFn: async () => {
      const res = await http.get<{ hoVaTen?: string; fullName?: string; email?: string }>('/api/profile');
      const name = res.data?.hoVaTen || res.data?.fullName;
      if (name) {
        void useSessionStore.getState().updateFullName(name);
      }
      return res.data;
    },
    enabled: !!session,
  });

  if (!session) {
    return (
      <Screen>
        <View style={styles.notLoggedInContainer}>
          <StillGoodBrand size={32} color={colors.primary} />
          <Text style={styles.notLoggedInTitle}>Chào mừng bạn đến với StillGood</Text>
          <Text style={styles.notLoggedInDesc}>
            Đăng nhập để theo dõi đơn hàng, lưu địa chỉ giao hàng và nhận nhiều ưu đãi giảm giá thực phẩm mỗi ngày.
          </Text>
          <View style={styles.authButtons}>
            <Button
              label="Đăng nhập"
              variant="primary"
              size="lg"
              onPress={() => router.push('/login')}
            />
            <Button
              label="Tạo tài khoản mới"
              variant="outline"
              size="lg"
              onPress={() => router.push('/register')}
            />
          </View>
        </View>
      </Screen>
    );
  }

  const addressCount = addressesQuery.data?.length ?? 0;
  const fullName = fixMojibake(profileQuery.data?.hoVaTen || profileQuery.data?.fullName || session.fullName);
  const initial = fullName ? fullName.trim().charAt(0).toUpperCase() : 'U';

  const confirmLogout = () => {
    Alert.alert('Xác nhận đăng xuất', 'Bạn có chắc chắn muốn đăng xuất khỏi tài khoản?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Đăng xuất', style: 'destructive', onPress: () => logout.mutate() },
    ]);
  };

  return (
    <Screen>
      <View style={styles.container}>
        {/* Profile Card Header */}
        <View style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>{initial}</Text>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.profileName}>{fullName}</Text>
            {session.email ? <Text style={styles.profileEmail}>{session.email}</Text> : null}
            <View style={styles.roleBadge}>
              <Ionicons name="shield-checkmark" size={11} color={colors.primary} />
              <Text style={styles.roleText}>
                {session.role === 'Buyer' ? 'Khách hàng thành viên' : session.role}
              </Text>
            </View>
          </View>
        </View>

        {/* Account Menu */}
        <View style={styles.menuCard}>
          <Text style={styles.menuHeading}>Quản lý tài khoản</Text>

          <Pressable
            style={styles.menuRow}
            onPress={() => router.push('/notifications')}
            accessibilityRole="button"
          >
            <View style={[styles.menuIconCircle, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="notifications" size={18} color="#D97706" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.menuLabel}>Thông báo</Text>
                {unreadNotifs > 0 && (
                  <View style={styles.menuBadge}>
                    <Text style={styles.menuBadgeText}>{unreadNotifs}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.menuSub}>
                {unreadNotifs > 0 ? `${unreadNotifs} thông báo mới chưa đọc` : 'Cập nhật đơn hàng và khuyến mãi'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable
            style={styles.menuRow}
            onPress={() => router.push('/addresses')}
            accessibilityRole="button"
          >
            <View style={[styles.menuIconCircle, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="location" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.menuLabel}>Sổ địa chỉ nhận hàng</Text>
              <Text style={styles.menuSub}>{addressCount > 0 ? `${addressCount} địa chỉ đã lưu` : 'Thêm địa chỉ giao hàng'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable
            style={styles.menuRow}
            onPress={() => router.push('/(tabs)/orders')}
            accessibilityRole="button"
          >
            <View style={[styles.menuIconCircle, { backgroundColor: '#E0F2FE' }]}>
              <Ionicons name="receipt" size={18} color="#0284C7" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.menuLabel}>Đơn hàng của tôi</Text>
              <Text style={styles.menuSub}>Theo dõi và quản lý lịch sử đơn hàng</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable
            style={styles.menuRow}
            onPress={() =>
              Alert.alert(
                'Ví hoàn tiền StillGood',
                'Số dư ví hoàn tiền và lịch sử giao dịch được đồng bộ trực tiếp khi bạn hoàn thành các đơn hàng giải cứu thực phẩm.',
              )
            }
            accessibilityRole="button"
          >
            <View style={[styles.menuIconCircle, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="wallet" size={18} color="#D97706" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.menuLabel}>Ví hoàn tiền</Text>
              <Text style={styles.menuSub}>Tiền hoàn từ đơn hàng và bồi hoàn</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
          </Pressable>
        </View>

        {/* Support & Policies Card */}
        <View style={styles.menuCard}>
          <Text style={styles.menuHeading}>Hỗ trợ & Thông tin</Text>

          <Pressable
            style={styles.menuRow}
            onPress={() =>
              Alert.alert(
                'Cam kết chất lượng',
                'StillGood cam kết 100% minh bạch hạn sử dụng từng lô hàng và hỗ trợ hoàn tiền nếu sản phẩm không đúng mô tả.',
              )
            }
          >
            <View style={[styles.menuIconCircle, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="shield-checkmark" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.menuLabel}>Chính sách bảo đảm chất lượng</Text>
              <Text style={styles.menuSub}>Quy định kiểm định và hoàn trả</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
          </Pressable>

          <View style={styles.menuDivider} />

          <Pressable
            style={styles.menuRow}
            onPress={() =>
              Alert.alert('Trung tâm trợ giúp', 'Tổng đài hỗ trợ StillGood: 1900 1234 (8:00 - 21:00 hàng ngày).')
            }
          >
            <View style={[styles.menuIconCircle, { backgroundColor: '#F3E8FF' }]}>
              <Ionicons name="headset" size={18} color="#9333EA" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.menuLabel}>Trung tâm trợ giúp</Text>
              <Text style={styles.menuSub}>Liên hệ tổng đài hoặc gửi phản hồi</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
          </Pressable>
        </View>

        {/* Logout Button */}
        <Button
          label="Đăng xuất tài khoản"
          variant="outline"
          size="lg"
          icon={<Ionicons name="log-out-outline" size={18} color={colors.danger} />}
          onPress={confirmLogout}
          loading={logout.isPending}
          style={{ borderColor: colors.danger, marginTop: 4 }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingVertical: 12,
    paddingBottom: 24,
  },
  notLoggedInContainer: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 36,
    paddingHorizontal: 16,
  },
  notLoggedInTitle: {
    fontFamily: fonts.black,
    fontSize: 20,
    color: colors.text,
    textAlign: 'center',
    marginTop: 8,
  },
  notLoggedInDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 300,
  },
  authButtons: {
    width: '100%',
    gap: 10,
    marginTop: 16,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: fonts.black,
    fontSize: 22,
    color: '#FFFFFF',
  },
  profileName: {
    fontFamily: fonts.black,
    fontSize: 16,
    color: colors.text,
  },
  profileEmail: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    marginTop: 2,
  },
  roleText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.primary,
  },
  menuCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  menuHeading: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  menuIconCircle: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  menuSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  menuDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  menuBadge: {
    backgroundColor: colors.price,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  menuBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: '#FFFFFF',
  },
});
