import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFavoritesStore } from '@/core/store/favoritesStore';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { DealTemperature } from '@/shared/ui/DealTemperature';
import { ExpiryBadge } from '@/shared/ui/ExpiryBadge';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { expiryTag } from '@/shared/utils/expiry';
import { money } from '@/shared/utils/format';

import { useProductDetail } from '../hooks/useProducts';
import type { ProductSummary } from '../types/product';

export function ProductCard({ product }: { product: ProductSummary }) {
  const hasServerPricing = product.price !== undefined;
  const detail = useProductDetail(product.id, { enabled: !hasServerPricing });
  const fallbackLot = detail.data?.lots[0];

  const currentPrice = hasServerPricing ? product.price : fallbackLot?.price;
  const discount = hasServerPricing ? (product.discount ?? 0) : (fallbackLot?.discount ?? 0);
  const originalPrice = hasServerPricing ? product.originalPrice : (fallbackLot?.originalPrice ?? product.originalPrice);
  const expiry = hasServerPricing ? product.expiry : fallbackLot?.expiry;

  const expiryInfo = expiry ? expiryTag(expiry) : undefined;
  const displayDiscount = Math.round(discount);

  const isFavorite = useFavoritesStore((s) => s.isFavorite(product.id));
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);

  return (
    <Link href={{ pathname: '/product/[id]', params: { id: String(product.id) } }} asChild>
      <Pressable accessibilityRole="button" style={styles.card}>
        {/* Photo Container with overlay badges */}
        <View style={styles.imageContainer}>
          <RemoteImage src={product.image} style={styles.image} />

          {/* Top-left: Favorite Wishlist Button */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            onPress={(e) => {
              e.stopPropagation();
              toggleFavorite(product.id);
            }}
            style={styles.favoriteBtn}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={15}
              color={isFavorite ? colors.price : colors.textMuted}
            />
          </Pressable>

          {/* Top-right: Red discount badge */}
          {displayDiscount > 0 ? (
            <View style={styles.discountBadge}>
              <Text style={styles.discountText}>−{displayDiscount}%</Text>
            </View>
          ) : null}

          {/* Bottom-left: Expiry chip overlay on image */}
          {expiry ? (
            <View style={styles.expiryOverlay}>
              <ExpiryBadge expiry={expiry} compact />
            </View>
          ) : null}
        </View>

        {/* Card Body */}
        <View style={styles.body}>
          {/* Meta row: Category tag + Deal Temperature */}
          <View style={styles.metaRow}>
            <View style={styles.categoryTag}>
              <Text numberOfLines={1} style={styles.categoryText}>
                {product.category}
              </Text>
            </View>
            <DealTemperature discount={discount} expiryTone={expiryInfo?.tone} />
          </View>

          {/* Product Name (2 lines) */}
          <Text numberOfLines={2} style={styles.name}>
            {product.name}
          </Text>

          {/* Rating & Sold count */}
          <View style={styles.statsRow}>
            <View style={styles.ratingBox}>
              <Ionicons name="star" size={11} color="#EAB308" />
              <Text style={styles.ratingText}>
                {product.rating > 0 ? product.rating.toFixed(1) : '5.0'}
              </Text>
            </View>
            <Text style={styles.dotSeparator}>·</Text>
            <Text style={styles.soldText}>
              Đã bán {product.soldCount > 1000 ? `${(product.soldCount / 1000).toFixed(1)}k` : product.soldCount}
            </Text>
          </View>

          {/* Price & Action Row */}
          <View style={styles.priceRow}>
            <View style={styles.priceLockup}>
              {currentPrice !== undefined ? (
                <>
                  <Text numberOfLines={1} style={styles.price}>{money(currentPrice)}</Text>
                  {currentPrice < originalPrice ? (
                    <Text numberOfLines={1} style={styles.original}>{money(originalPrice)}</Text>
                  ) : null}
                </>
              ) : (
                <Text numberOfLines={1} style={styles.price}>{money(product.originalPrice)}</Text>
              )}
            </View>

            {/* + Mua ngay pill button */}
            <View style={styles.addBtn}>
              <Ionicons name="cart-outline" size={13} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Mua ngay</Text>
            </View>
          </View>

          {/* Store name footer */}
          <View style={styles.storeRow}>
            <Ionicons name="storefront-outline" size={11} color={colors.textMuted} />
            <Text numberOfLines={1} style={styles.storeName}>
              {product.storeName || 'Cửa hàng đối tác'}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#F3F5F4',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  favoriteBtn: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
    zIndex: 2,
  },
  discountBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: colors.price,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderBottomLeftRadius: 8,
    shadowColor: colors.price,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 2,
  },
  discountText: {
    fontFamily: fonts.black,
    fontSize: 11,
    color: '#FFFFFF',
    lineHeight: 14,
  },
  expiryOverlay: {
    position: 'absolute',
    left: 6,
    bottom: 6,
  },
  body: {
    padding: 10,
    gap: 4,
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  categoryTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
    maxWidth: 90,
  },
  categoryText: {
    fontFamily: fonts.semiBold,
    fontSize: 10,
    color: colors.primary,
  },
  name: {
    fontFamily: fonts.semiBold,
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
    minHeight: 36,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.text,
  },
  dotSeparator: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  soldText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 'auto',
    paddingTop: 6,
  },
  priceLockup: {
    flex: 1,
  },
  price: {
    fontFamily: fonts.black,
    color: colors.price,
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  original: {
    fontFamily: fonts.regular,
    color: colors.textLight,
    fontSize: 11,
    textDecorationLine: 'line-through',
    marginTop: -1,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  addBtnText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 6,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  storeName: {
    fontFamily: fonts.medium,
    color: colors.textMuted,
    fontSize: 11,
    flex: 1,
  },
});
