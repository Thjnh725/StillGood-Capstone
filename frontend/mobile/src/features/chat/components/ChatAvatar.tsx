import { Image, StyleSheet, Text, View } from 'react-native';
import { env } from '@/core/config/env';
import { colors } from '@/shared/theme/tokens';

export function ChatAvatar({ name, image }: { name: string; image?: string | null }) {
  const uri = image
    ? /^https?:\/\//i.test(image)
      ? image
      : `${env.apiUrl}/${image.replace(/^\/+/, '')}`
    : undefined;
  return uri ? (
    <Image source={{ uri }} style={styles.avatar} accessibilityLabel={name} />
  ) : (
    <View style={styles.fallback}>
      <Text style={styles.initial}>{name.slice(0, 1).toUpperCase() || '?'}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: 22 },
  fallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E5F4EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.primary, fontWeight: '700', fontSize: 20 },
});
