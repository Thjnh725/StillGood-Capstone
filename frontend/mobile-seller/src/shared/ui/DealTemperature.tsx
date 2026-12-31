import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { fonts, radius } from '../theme/tokens';

export type DealTier = 'hot' | 'warm' | 'cool';

export function calculateDealTemperature(
  discount: number,
  expiryTone?: string,
): { degrees: number; tier: DealTier; label: string } {
  const safeDiscount = Math.max(0, Math.min(100, Math.round(discount || 0)));
  let bonus = 0;
  if (expiryTone === 'urgent') bonus = 50;
  else if (expiryTone === 'soon') bonus = 25;
  else if (expiryTone === 'approaching') bonus = 10;

  const degrees = Math.round(safeDiscount * 2 + bonus);
  let tier: DealTier = 'cool';
  if (degrees >= 100) tier = 'hot';
  else if (degrees >= 40) tier = 'warm';

  return { degrees, tier, label: `${degrees}°` };
}

export function DealTemperature({
  discount,
  expiryTone,
}: {
  discount: number;
  expiryTone?: string;
}) {
  const { tier, label } = calculateDealTemperature(discount, expiryTone);

  const theme =
    tier === 'hot'
      ? { bg: '#FEE2E2', fg: '#E53935', border: '#FECACA', icon: 'flame' as const }
      : tier === 'warm'
        ? { bg: '#FEF3C7', fg: '#B45309', border: '#FDE68A', icon: 'flash' as const }
        : { bg: '#E6F7ED', fg: '#087F45', border: '#C7EED6', icon: 'trending-up' as const };

  return (
    <View style={[styles.pill, { backgroundColor: theme.bg, borderColor: theme.border }]}>
      <Ionicons name={theme.icon} size={11} color={theme.fg} />
      <Text style={[styles.degree, { color: theme.fg }]}>{label}</Text>
      {tier === 'hot' ? (
        <View style={styles.hotTag}>
          <Text style={styles.hotTagText}>HOT</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  degree: {
    fontFamily: fonts.black,
    fontSize: 10,
    lineHeight: 13,
  },
  hotTag: {
    backgroundColor: '#E53935',
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 3,
    marginLeft: 2,
  },
  hotTagText: {
    fontFamily: fonts.black,
    fontSize: 8,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
});

