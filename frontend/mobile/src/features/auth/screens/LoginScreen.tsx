import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { Screen } from '@/shared/ui/Screen';
import { StillGoodBrand } from '@/shared/ui/StillGoodBrand';
import { TextField } from '@/shared/ui/TextField';
import { applyServerErrors } from '@/shared/utils/formErrors';

import { useLogin } from '../hooks/useAuth';
import { loginSchema, type LoginForm } from '../schemas/authSchemas';

export function LoginScreen() {
  const router = useRouter();
  const login = useLogin();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  const submit = handleSubmit((values) => {
    setFormError(null);
    login.mutate(values, {
      onSuccess: () => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(tabs)/cart');
        }
      },
      onError: (e) => setFormError(applyServerErrors(e, setError, ['username', 'password'])),
    });
  });

  return (
    <Screen>
      <View style={styles.container}>
        {/* Brand Hero */}
        <View style={styles.brandHero}>
          <StillGoodBrand size={32} color={colors.primary} />
          <Text style={styles.heroSubtitle}>
            Khám phá thực phẩm còn hạn sử dụng với giá tốt. Mua sắm tiết kiệm, cùng giảm lãng phí mỗi ngày.
          </Text>

          {/* Perks list matching web */}
          <View style={styles.perksList}>
            <View style={styles.perkItem}>
              <Ionicons name="leaf" size={16} color={colors.primary} />
              <Text style={styles.perkText}>Giá tốt mỗi ngày, giảm lãng phí thực phẩm</Text>
            </View>
            <View style={styles.perkItem}>
              <Ionicons name="storefront" size={16} color={colors.primary} />
              <Text style={styles.perkText}>Nhận tại cửa hàng hoặc giao tận nơi</Text>
            </View>
            <View style={styles.perkItem}>
              <Ionicons name="shield-checkmark" size={16} color={colors.primary} />
              <Text style={styles.perkText}>Hạn dùng minh bạch, cam kết an toàn thực phẩm</Text>
            </View>
          </View>
        </View>

        {/* Form Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Chào mừng trở lại</Text>
          <Text style={styles.cardSubtitle}>Đăng nhập để tiếp tục mua sắm và săn deal.</Text>

          <View style={{ gap: 14, marginTop: 10 }}>
            <Controller
              control={control}
              name="username"
              render={({ field, fieldState }) => (
                <TextField
                  label="Tên đăng nhập hoặc Email"
                  placeholder="Nhập tên đăng nhập hoặc email"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  autoComplete="username"
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field, fieldState }) => (
                <TextField
                  label="Mật khẩu"
                  placeholder="Nhập mật khẩu của bạn"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={fieldState.error?.message}
                  isPassword
                  autoComplete="current-password"
                />
              )}
            />

            <View style={styles.forgotRow}>
              <Pressable
                onPress={() =>
                  Alert.alert(
                    'Khôi phục mật khẩu',
                    'Vui lòng liên hệ quản trị viên hoặc sử dụng tính năng khôi phục mật khẩu qua Email trên phiên bản web để nhận mã xác nhận OTP.',
                  )
                }
              >
                <Text style={styles.forgotLink}>Quên mật khẩu?</Text>
              </Pressable>
            </View>

            {formError ? <Text style={styles.error}>{formError}</Text> : null}

            <Button
              label="Đăng nhập"
              variant="primary"
              size="lg"
              iconRight={<Ionicons name="arrow-forward" size={16} color="#FFFFFF" />}
              onPress={submit}
              loading={login.isPending}
              style={{ marginTop: 6 }}
            />
          </View>
        </View>

        {/* Footer switch to Register */}
        <View style={styles.footerRow}>
          <Text style={styles.footerMuted}>Chưa có tài khoản? </Text>
          <Link href="/register" style={styles.footerLink}>
            Đăng ký ngay
          </Link>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingVertical: 12,
  },
  brandHero: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  heroSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  perksList: {
    gap: 6,
    marginTop: 8,
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    width: '100%',
  },
  perkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  perkText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  card: {
    backgroundColor: colors.surface,
    padding: 20,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTitle: {
    fontFamily: fonts.black,
    fontSize: 20,
    color: colors.text,
  },
  cardSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  forgotRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  forgotLink: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.primary,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.medium,
    fontSize: 13,
    backgroundColor: colors.dangerSoft,
    padding: 8,
    borderRadius: radius.sm,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 8,
  },
  footerMuted: {
    fontFamily: fonts.regular,
    color: colors.textMuted,
    fontSize: 14,
  },
  footerLink: {
    fontFamily: fonts.bold,
    color: colors.primary,
    fontSize: 14,
  },
});
