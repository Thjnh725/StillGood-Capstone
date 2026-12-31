import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { toQR } from 'toqr';

import { colors, fonts } from '@/shared/theme/tokens';

/** Encode locally so pickup credentials never leave the app for an image service. */
export function PickupCode({ orderId, code }: { orderId: number; code: string }) {
  const matrix = useMemo(() => toQR(`stillgood:pickup:${orderId}:${code}`), [orderId, code]);
  const side = Math.sqrt(matrix.length);
  const cell = Math.max(3, Math.floor(220 / (side + 8)));
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Mã nhận hàng</Text>
      <View accessible accessibilityLabel="Mã QR nhận hàng" style={{ padding: cell * 4, backgroundColor: '#FFFFFF' }}>
        {Array.from({ length: side }, (_, row) => (
          <View key={row} style={{ flexDirection: 'row' }}>
            {Array.from({ length: side }, (_, col) => (
              <View key={col} style={{ width: cell, height: cell, backgroundColor: matrix[row * side + col] ? '#000000' : '#FFFFFF' }} />
            ))}
          </View>
        ))}
      </View>
      <Text selectable style={styles.code}>{code}</Text>
      <Text style={styles.hint}>Đưa mã QR hoặc đọc mã này cho người bán khi nhận hàng.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16 },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  code: { fontFamily: fonts.bold, fontSize: 20, color: colors.primary, textAlign: 'center' },
  hint: { fontFamily: fonts.regular, color: colors.textMuted, textAlign: 'center', fontSize: 13 },
});

