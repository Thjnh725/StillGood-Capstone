import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';

import type { Store } from '../types/store';
import { distanceLabel } from '../utils/distance';

export function StoreCard({
  store,
  onVisitStore,
}: {
  store: Store;
  onVisitStore?: (store: Store) => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => onVisitStore?.(store)}
      accessibilityRole="button"
    >
      {/* Top row: Store Icon & Info */}
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          {store.image ? (
            <RemoteImage src={store.image} style={styles.storeImage} />
          ) : (
            <Ionicons name="storefront" size={26} color={colors.primary} />
          )}
        </View>

        <View style={styles.headerInfo}>
          <Text style={styles.storeName} numberOfLines={1}>
            {store.name}
          </Text>
          <View style={styles.addressRow}>
            <Ionicons name="location-outline" size={13} color={colors.primary} />
            <Text style={styles.addressText} numberOfLines={1}>
              {store.address}
            </Text>
          </View>
          {store.distance != null && (
            <View style={styles.distanceBadge}>
              <Ionicons name="navigate-outline" size={11} color={colors.primary} />
              <Text style={styles.distanceText}>Cách {distanceLabel(store.distance)}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Description */}
      {store.description ? (
        <Text style={styles.description} numberOfLines={2}>
          {store.description}
        </Text>
      ) : null}

      {/* Category chips */}
      {store.categories.length > 0 && (
        <View style={styles.categoriesRow}>
          {store.categories.slice(0, 4).map((cat) => (
            <View key={cat.id} style={styles.categoryChip}>
              <Text style={styles.categoryChipText}>{cat.name}</Text>
            </View>
          ))}
          {store.categories.length > 4 && (
            <View style={styles.categoryChipMore}>
              <Text style={styles.categoryChipMoreText}>+{store.categories.length - 4}</Text>
            </View>
          )}
        </View>
      )}

      {/* Footer: Product count & Action */}
      <View style={styles.footerRow}>
        <View style={styles.productCountBadge}>
          <Ionicons name="cube-outline" size={14} color={colors.primary} />
          <Text style={styles.productCountText}>
            <Text style={styles.productCountBold}>{store.productCount}</Text> sản phẩm đang bán
          </Text>
        </View>

        {onVisitStore && (
          <Pressable
            style={styles.visitBtn}
            onPress={(e) => {
              e.stopPropagation();
              onVisitStore(store);
            }}
            accessibilityRole="button"
          >
            <Text style={styles.visitBtnText}>Ghé thăm shop</Text>
            <Ionicons name="arrow-forward" size={13} color="#FFFFFF" />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    gap: 10,
  },
  cardPressed: {
    opacity: 0.9,
    borderColor: colors.primary,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(8, 127, 69, 0.15)',
  },
  storeImage: {
    width: '100%',
    height: '100%',
  },
  headerInfo: {
    flex: 1,
    gap: 3,
  },
  storeName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addressText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    flex: 1,
  },
  distanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E6F7ED',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    marginTop: 4,
  },
  distanceText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.primary,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  categoriesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  categoryChip: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  categoryChipText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.primary,
  },
  categoryChipMore: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  categoryChipMoreText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textMuted,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  productCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  productCountText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  productCountBold: {
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  visitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  visitBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
});

