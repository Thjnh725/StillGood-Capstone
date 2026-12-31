import { Image, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '../theme/tokens';

const ICON_WHITE = require('../../../assets/brand-cart-white.png');
const ICON_GREEN = require('../../../assets/brand-cart-green.png');

export function StillGoodBrand({
  size = 22,
  color = '#FFFFFF',
  showIcon = true,
}: {
  size?: number;
  color?: string;
  showIcon?: boolean;
}) {
  const isLight = color === '#FFFFFF' || color === '#fff' || color.toLowerCase() === '#ffffff';
  const iconSource = isLight ? ICON_WHITE : ICON_GREEN;
  const iconHeight = Math.round(size * 1.15);
  const iconWidth = Math.round(iconHeight * (172 / 128));

  return (
    <View style={styles.row}>
      {showIcon && (
        <Image
          source={iconSource}
          style={{ width: iconWidth, height: iconHeight }}
          resizeMode="contain"
        />
      )}
      <View style={styles.textRow}>
        <Text style={[styles.brandText, { fontSize: size, color }]}>StillGood</Text>
        <Text style={[styles.dot, { fontSize: size }]}>.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  textRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandText: {
    fontFamily: fonts.black,
    letterSpacing: -0.8,
  },
  dot: {
    fontFamily: fonts.black,
    color: colors.accent,
  },
});
