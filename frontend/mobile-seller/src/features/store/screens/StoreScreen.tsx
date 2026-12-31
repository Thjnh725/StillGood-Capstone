import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Modal,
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
import { useSellerLogout } from '@/features/auth/hooks/useAuth';
import { useRequestWithdrawal, useSellerWallet } from '@/features/wallet/hooks/useWallet';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { LoadingView } from '@/shared/ui/StateViews';
import { TextField } from '@/shared/ui/TextField';
import { formatApiDateTime } from '@/shared/utils/datetime';
import { money } from '@/shared/utils/format';

export function StoreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useSessionStore((s) => s.session);
  const { activeStore } = useSellerStore();
  const logoutMutation = useSellerLogout();

  const { data: wallet, isLoading: walletLoading, refetch: refetchWallet, isRefetching } = useSellerWallet();
  const withdrawMutation = useRequestWithdrawal();

  // Withdraw Modal State
  const [withdrawModalVisible, setWithdrawModalVisible] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [bankName, setBankName] = useState(wallet?.nganHangMacDinh || 'Vietcombank');
  const [accountNumber, setAccountNumber] = useState(wallet?.soTaiKhoanMacDinh || '0123456789');
  const [accountHolder, setAccountHolder] = useState(wallet?.tenChuTaiKhoanMacDinh || session?.fullName || '');

  const handleWithdrawSubmit = async () => {
    const amount = Number(withdrawAmount.replace(/[^0-9]/g, ''));
    if (!amount || amount < 50_000) {
      Alert.alert('Số tiền không hợp lệ', 'Số tiền rút tối thiểu là 50,000 đ.');
      return;
    }
    if (wallet && amount > (wallet.soDuKhaDung || 0)) {
      Alert.alert('Không đủ số dư', 'Số tiền rút vượt quá số dư khả dụng.');
      return;
    }

    try {
      await withdrawMutation.mutateAsync({
        soTien: amount,
        nganHang: bankName.trim(),
        soTaiKhoan: accountNumber.trim(),
        tenChuTaiKhoan: accountHolder.trim().toUpperCase(),
      });
      setWithdrawModalVisible(false);
      setWithdrawAmount('');
      Alert.alert('Gửi yêu cầu thành công', 'Yêu cầu rút tiền của bạn đang được hệ thống xử lý.');
    } catch (err: any) {
      Alert.alert('Lỗi', err?.message || 'Không thể tạo yêu cầu rút tiền.');
    }
  };

  const confirmLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất khỏi Kênh Người Bán?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Đăng xuất',
        style: 'destructive',
        onPress: () => logoutMutation.mutate(),
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      {/* Top Header */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top + 8, 12) }]}>
        <Text style={styles.title}>Cửa hàng & Tài khoản</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetchWallet()} />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Wallet Card */}
        <View style={styles.walletCard}>
          <View style={styles.walletHeader}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.walletLabel}>Số dư ví người bán</Text>
              <Text style={styles.walletBalance}>{money(wallet?.soDuKhaDung ?? 0)}</Text>
            </View>
            <View style={styles.walletIconCircle}>
              <Ionicons name="wallet" size={24} color="#087F45" />
            </View>
          </View>

          <View style={styles.walletStatsRow}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Tiền chờ giải ngân</Text>
              <Text style={styles.statVal}>{money(wallet?.soDuChoVe ?? 0)}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Tổng tiền đã rút</Text>
              <Text style={styles.statVal}>{money(wallet?.tongTienDaRut ?? 0)}</Text>
            </View>
          </View>

          <Pressable
            style={styles.withdrawBtn}
            onPress={() => setWithdrawModalVisible(true)}
          >
            <Ionicons name="arrow-up-circle-outline" size={18} color="#087F45" />
            <Text style={styles.withdrawBtnText}>Rút tiền về tài khoản ngân hàng</Text>
          </Pressable>
        </View>

        {/* 2. Store Profile Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="storefront" size={20} color="#087F45" />
            <Text style={styles.cardTitle}>Thông tin gian hàng</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Tên cửa hàng:</Text>
            <Text style={styles.infoValue}>{activeStore?.tenCuaHang || 'Chưa cập nhật'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Địa chỉ:</Text>
            <Text style={[styles.infoValue, { flex: 1, textAlign: 'right' }]}>
              {activeStore?.diaChi || 'Chưa cập nhật'}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Hotline:</Text>
            <Text style={styles.infoValue}>{activeStore?.hotline || 'Chưa cập nhật'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Giờ mở cửa:</Text>
            <Text style={styles.infoValue}>{activeStore?.gioLamViec || '08:00 - 21:00'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Trạng thái xét duyệt:</Text>
            <View style={styles.approvedPill}>
              <Ionicons name="checkmark-circle" size={13} color="#087F45" />
              <Text style={styles.approvedText}>
                {activeStore?.trangThaiXetDuyet === 'APPROVED' ? 'Đã duyệt' : activeStore?.trangThaiXetDuyet || 'Hoạt động'}
              </Text>
            </View>
          </View>
        </View>

        {/* 3. Account & Security Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="person-circle" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>Chủ sở hữu</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Họ và tên:</Text>
            <Text style={styles.infoValue}>{session?.fullName || 'Chưa cập nhật'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Email:</Text>
            <Text style={styles.infoValue}>{session?.email || 'Chưa cập nhật'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Vai trò tài khoản:</Text>
            <Text style={styles.infoValue}>Người bán (Seller)</Text>
          </View>
        </View>

        {/* 4. Logout Button */}
        <Button
          label="Đăng xuất khỏi Kênh Người Bán"
          variant="outline"
          size="lg"
          icon={<Ionicons name="log-out-outline" size={18} color={colors.danger} />}
          onPress={confirmLogout}
          loading={logoutMutation.isPending}
          style={{ borderColor: colors.danger, marginTop: 8 }}
        />
      </ScrollView>

      {/* Modal: Request Withdrawal */}
      <Modal
        visible={withdrawModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setWithdrawModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Rút tiền về ngân hàng</Text>
              <Pressable
                onPress={() => setWithdrawModalVisible(false)}
                hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
                accessibilityRole="button"
                accessibilityLabel="Đóng modal"
              >
                <Ionicons name="close" size={24} color={colors.textLight} />
              </Pressable>
            </View>

            <View style={{ gap: 14 }}>
              <View style={styles.balanceReminder}>
                <Text style={styles.reminderLabel}>Số dư khả dụng:</Text>
                <Text style={styles.reminderVal}>{money(wallet?.soDuKhaDung || 0)}</Text>
              </View>

              <TextField
                label="Số tiền muốn rút (VND) *"
                placeholder="Ví dụ: 100000"
                value={withdrawAmount}
                onChangeText={setWithdrawAmount}
                keyboardType="numeric"
              />

              <TextField
                label="Ngân hàng thụ hưởng *"
                placeholder="Vietcombank, MB, Techcombank..."
                value={bankName}
                onChangeText={setBankName}
              />

              <TextField
                label="Số tài khoản ngân hàng *"
                placeholder="Nhập số tài khoản"
                value={accountNumber}
                onChangeText={setAccountNumber}
                keyboardType="numeric"
              />

              <TextField
                label="Tên chủ tài khoản (viết hoa không dấu) *"
                placeholder="NGUYEN VAN A"
                value={accountHolder}
                onChangeText={setAccountHolder}
                autoCapitalize="characters"
              />

              <Button
                label={withdrawMutation.isPending ? 'Đang gửi...' : 'Gửi yêu cầu rút tiền'}
                variant="primary"
                size="lg"
                onPress={handleWithdrawSubmit}
                loading={withdrawMutation.isPending}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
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
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  walletCard: {
    backgroundColor: '#DCFCE7',
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: '#86EFAC',
    gap: 14,
  },
  walletHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#166534',
  },
  walletBalance: {
    fontFamily: fonts.bold,
    fontSize: 24,
    color: '#087F45',
  },
  walletIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletStatsRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: 12,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  statDivider: {
    width: 1,
    backgroundColor: '#E2E8F0',
  },
  statLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  statVal: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  withdrawBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  withdrawBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#087F45',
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
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  infoLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  infoValue: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
  },
  approvedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  approvedText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#087F45',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 20,
    gap: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  balanceReminder: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDF4',
    padding: 10,
    borderRadius: radius.md,
  },
  reminderLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#166534',
  },
  reminderVal: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#087F45',
  },
});
