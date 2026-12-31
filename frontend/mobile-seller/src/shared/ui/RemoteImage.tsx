import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';

import { resolveImageUrl } from '@/shared/utils/imageUrl';

import { colors } from '../theme/tokens';

export { resolveImageUrl };

export function RemoteImage({ src, style }: { src?: string | null; style?: StyleProp<ImageStyle> }) {
  const uri = resolveImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!uri || failed) {
    return (
      <View style={[styles.fallback, style]}>
        <Ionicons name="image-outline" size={22} color={colors.textLight} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={[{ backgroundColor: colors.surface2 }, style]}
      contentFit="cover"
      transition={150}
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  fallback: {
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
