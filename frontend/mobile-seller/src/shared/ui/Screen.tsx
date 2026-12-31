import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../theme/tokens';

type Props = { children: React.ReactNode; scroll?: boolean; contentStyle?: StyleProp<ViewStyle> };

/** Nền + safe area. Màn hình cuộn được giữ tap khi bàn phím đang mở. */
export function Screen({ children, scroll = true, contentStyle }: Props) {
  const insets = useSafeAreaInsets();
  if (!scroll) {
    return <View style={[styles.root, { paddingBottom: insets.bottom }, contentStyle]}>{children}</View>;
  }
  return (
    <ScrollView
      style={styles.root}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[{ padding: 16, gap: 16, paddingBottom: 24 + insets.bottom }, contentStyle]}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
