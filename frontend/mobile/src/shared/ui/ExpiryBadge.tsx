import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { expiryTag } from '../utils/expiry';
import { fonts, radius, toneColors } from '../theme/tokens';

export function ExpiryBadge({
  expiry,
  compact = false,
  style,
}: {
  expiry?: string;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { tone, text } = expiryTag(expiry);
  const c = toneColors[tone];

  // Nếu compact (dùng trên ảnh product card): chỉ lấy phần sau " · " nếu có (ví dụ "Còn 22 ngày")
  const displayText = compact && text.includes(' · ') ? text.split(' · ').slice(-1)[0] : text;

  return (
    <View style={[styles.badge, { backgroundColor: c.bg, borderColor: c.border }, style]}>
      <Ionicons name="time-outline" size={11} color={c.fg} />
      <Text numberOfLines={1} style={[styles.text, { color: c.fg }]}>
        {displayText}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: radius.xs,
    borderWidth: 0.5,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
  },
});
