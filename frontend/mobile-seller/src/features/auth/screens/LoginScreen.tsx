import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { StillGoodBrand } from '@/shared/ui/StillGoodBrand';
import { TextField } from '@/shared/ui/TextField';

import { useSellerLogin } from '../hooks/useAuth';

const QUICK_ACCOUNTS = [
  { username: 'seller5', label: 'Cửa hàng Q.6 (Đơn mới)', desc: 'Có đơn chờ duyệt' },
  { username: 'seller3', label: 'Cửa hàng Q.4 (25 Sản phẩm)', desc: 'Kho hàng đa dạng' },
  { username: 'seller10', label: 'Cửa hàng Q.12', desc: 'Có đơn mới' },
];

export function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const loginMutation = useSellerLogin();

  const [username, setUsername] = useState('seller5');
  const [password, setPassword] = useState('StillGood@123');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = () => {
    if (!username.trim() || !password.trim()) {
      setErrorMessage('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }
    setErrorMessage(null);
    loginMutation.mutate(
      { username: username.trim(), password },
      {
        onSuccess: () => {
          router.replace('/(tabs)');
        },
        onError: (err: any) => {
          setErrorMessage(err?.message || 'Đăng nhập không thành công. Vui lòng kiểm tra lại tài khoản.');
        },
      },
    );
  };

  const handleQuickSelect = (accUsername: string) => {
    setUsername(accUsername);
    setPassword('StillGood@123');
    setErrorMessage(null);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Brand Banner */}
        <View style={styles.header}>
          <StillGoodBrand size={32} color={colors.primary} />
          <View style={styles.badge}>
            <Ionicons name="storefront" size={14} color="#087F45" />
            <Text style={styles.badgeText}>KÊNH NGƯỜI BÁN</Text>
          </View>
          <Text style={styles.subTitle}>
            Quản lý gian hàng, xử lý đơn hàng và giải cứu thực phẩm cận hạn chuyên nghiệp
          </Text>
        </View>

        {/* Form Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Đăng nhập cửa hàng</Text>

          {/* Quick Select Buttons */}
          <Text style={styles.quickLabel}>Tài khoản mẫu thử nghiệm:</Text>
          <View style={styles.quickList}>
            {QUICK_ACCOUNTS.map((acc) => (
              <Pressable
                key={acc.username}
                style={[
                  styles.quickPill,
                  username === acc.username && styles.quickPillActive,
                ]}
                onPress={() => handleQuickSelect(acc.username)}
              >
                <Ionicons
                  name={username === acc.username ? 'radio-button-on' : 'radio-button-off'}
                  size={14}
                  color={username === acc.username ? '#FFFFFF' : colors.primary}
                />
                <View>
                  <Text
                    style={[
                      styles.quickText,
                      username === acc.username && styles.quickTextActive,
                    ]}
                  >
                    {acc.label}
                  </Text>
                  <Text
                    style={[
                      styles.quickSub,
                      username === acc.username && styles.quickSubActive,
                    ]}
                  >
                    {acc.username} · {acc.desc}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>

          {errorMessage && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          <View style={styles.fieldGroup}>
            <TextField
              label="Tên đăng nhập"
              placeholder="Nhập tên tài khoản người bán"
              value={username}
              onChangeText={(text) => {
                setUsername(text);
                setErrorMessage(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <TextField
              label="Mật khẩu"
              placeholder="Nhập mật khẩu"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setErrorMessage(null);
              }}
              isPassword
            />
          </View>

          <Button
            label={loginMutation.isPending ? 'Đang xác thực...' : 'Đăng nhập vào Kênh Bán Hàng'}
            variant="primary"
            size="lg"
            onPress={handleLogin}
            disabled={loginMutation.isPending}
            style={styles.submitBtn}
          />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerNote}>
            Hệ sinh thái StillGood · Nền tảng thương mại thực phẩm bền vững
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  scrollContent: {
    padding: 20,
    justifyContent: 'center',
    minHeight: '100%',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
    gap: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
    marginTop: 4,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#087F45',
    letterSpacing: 0.5,
  },
  subTitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: 20,
    marginTop: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  cardHeading: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
    marginBottom: 16,
  },
  quickLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 8,
  },
  quickList: {
    gap: 8,
    marginBottom: 16,
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.lg,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  quickPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  quickText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  quickTextActive: {
    color: '#FFFFFF',
  },
  quickSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  quickSubActive: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    padding: 12,
    borderRadius: radius.md,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.danger,
  },
  fieldGroup: {
    gap: 14,
    marginBottom: 20,
  },
  submitBtn: {
    marginTop: 4,
  },
  footer: {
    marginTop: 28,
    alignItems: 'center',
  },
  footerNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textLight,
    textAlign: 'center',
  },
});

