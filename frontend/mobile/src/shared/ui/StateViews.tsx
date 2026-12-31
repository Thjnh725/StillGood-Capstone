import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/core/api/apiError';

import { colors, fonts, radius } from '../theme/tokens';
import { Button } from './Button';

export function LoadingView({ message = 'Đang tải dữ liệu…' }: { message?: string }) {
  return (
    <View style={styles.center} accessibilityLabel="Đang tải">
      <View style={styles.loadingBox}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>{message}</Text>
      </View>
    </View>
  );
}

export function ErrorView({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  const message = error instanceof ApiError ? error.message : 'Đã xảy ra lỗi kết nối. Vui lòng kiểm tra lại.';
  return (
    <View style={styles.center}>
      <View style={styles.iconCircleError}>
        <Ionicons name="alert-circle-outline" size={32} color={colors.danger} />
      </View>
      <Text style={styles.title}>Không tải được dữ liệu</Text>
      <Text style={styles.text}>{message}</Text>
      {onRetry ? (
        <Button
          label="Thử lại ngay"
          variant="outline"
          size="md"
          onPress={onRetry}
          style={{ marginTop: 8 }}
        />
      ) : null}
    </View>
  );
}

export function EmptyView({
  title,
  text,
  iconName = 'cube-outline',
  action,
}: {
  title: string;
  text?: string;
  iconName?: React.ComponentProps<typeof Ionicons>['name'];
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.center}>
      <View style={styles.iconCircle}>
        <Ionicons name={iconName} size={36} color={colors.primary} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
      {action ? <View style={{ marginTop: 8 }}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  loadingBox: {
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  iconCircleError: {
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  text: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 18,
  },
});
