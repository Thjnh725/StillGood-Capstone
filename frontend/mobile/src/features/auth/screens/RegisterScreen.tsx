import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, StyleSheet, Text, View, type TextInputProps } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { Screen } from '@/shared/ui/Screen';
import { StillGoodBrand } from '@/shared/ui/StillGoodBrand';
import { TextField } from '@/shared/ui/TextField';
import { applyServerErrors } from '@/shared/utils/formErrors';

import { useRegister } from '../hooks/useAuth';
import { registerSchema, type RegisterForm } from '../schemas/authSchemas';

const SERVER_FIELDS = ['username', 'fullName', 'email', 'phoneNumber', 'password'] as const;

export function RegisterScreen() {
  const router = useRouter();
  const register = useRegister();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { username: '', fullName: '', email: '', phoneNumber: '', password: '', confirmPassword: '' },
  });

  const submit = handleSubmit(({ confirmPassword, ...values }) => {
    void confirmPassword;
    setFormError(null);
    register.mutate(values, {
      onSuccess: () => {
        Alert.alert('Đăng ký thành công', 'Tài khoản của bạn đã được tạo. Vui lòng đăng nhập.');
        router.replace('/login');
      },
      onError: (e) => setFormError(applyServerErrors(e, setError, SERVER_FIELDS)),
    });
  });

  const renderField = (name: keyof RegisterForm, label: string, isPassword?: boolean, extra: Partial<TextInputProps> = {}) => (
    <Controller
      control={control}
      name={name}
      render={({ field: f, fieldState }) => (
        <TextField
          label={label}
          value={f.value}
          onChangeText={f.onChange}
          error={fieldState.error?.message}
          isPassword={isPassword}
          {...extra}
        />
      )}
    />
  );

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.brandHero}>
          <StillGoodBrand size={30} color={colors.primary} />
          <Text style={styles.heroSubtitle}>
            Cùng mua sắm tiết kiệm và sống xanh hơn mỗi ngày với StillGood.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tạo tài khoản mới</Text>
          <Text style={styles.cardSubtitle}>Điền thông tin để bắt đầu hành trình mua sắm thông minh.</Text>

          <View style={{ gap: 12, marginTop: 12 }}>
            {renderField('username', 'Tên đăng nhập', false, { placeholder: 'Chọn tên đăng nhập', autoComplete: 'username-new' })}
            <Text>4–50 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới; không có khoảng trắng ở giữa.</Text>
            {renderField('fullName', 'Họ và tên', false, { placeholder: 'Ví dụ: Nguyễn Văn A', autoCapitalize: 'words' })}
            {renderField('email', 'Địa chỉ Email', false, { placeholder: 'email@example.com', keyboardType: 'email-address', autoComplete: 'email' })}
            {renderField('phoneNumber', 'Số điện thoại', false, { placeholder: 'Ví dụ: 0912345678', keyboardType: 'phone-pad', autoComplete: 'tel' })}
            {renderField('password', 'Mật khẩu', true, { placeholder: 'Tối thiểu 8 ký tự', autoComplete: 'new-password' })}
            {renderField('confirmPassword', 'Xác nhận mật khẩu', true, { placeholder: 'Nhập lại mật khẩu' })}

            {formError ? <Text style={styles.error}>{formError}</Text> : null}

            <Button
              label="Tạo tài khoản"
              variant="primary"
              size="lg"
              iconRight={<Ionicons name="arrow-forward" size={16} color="#FFFFFF" />}
              onPress={submit}
              loading={register.isPending}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.footerMuted}>Đã có tài khoản? </Text>
          <Link href="/login" style={styles.footerLink}>
            Đăng nhập ngay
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
    gap: 6,
    paddingVertical: 6,
  },
  heroSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 20,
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
