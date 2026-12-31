import { formatLotExpiry } from '@/shared/utils/lot-expiry-display';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useSessionStore } from '@/core/auth/sessionStore';
import { useFavoritesStore } from '@/core/store/favoritesStore';
import { useAssistantStore } from '@/features/assistant/store/assistantStore';
import { useAddToCart, useCart } from '@/features/cart/hooks/useCart';
import { useStores } from '@/features/stores/hooks/useStores';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { DealTemperature } from '@/shared/ui/DealTemperature';
import { ExpiryBadge } from '@/shared/ui/ExpiryBadge';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { Screen } from '@/shared/ui/Screen';
import { EmptyView, ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { formatApiDateTime } from '@/shared/utils/datetime';
import { expiryTag } from '@/shared/utils/expiry';
import { money } from '@/shared/utils/format';

import { ProductCard } from '../components/ProductCard';
import { ProductReviews } from '../components/ProductReviews';
import { useProductDetail, useProductList } from '../hooks/useProducts';


export function ProductDetailScreen({ productId }: { productId: number }) {
  const router = useRouter();
  const session = useSessionStore((s) => s.session);
  const detail = useProductDetail(productId);
  const addToCart = useAddToCart();
  const cartQuery = useCart();
  const cartCount = cartQuery.data?.lines.reduce((acc, l) => acc + l.quantity, 0) ?? 0;

  const storesQuery = useStores();
  const stores = storesQuery.data ?? [];

  const isFavorite = useFavoritesStore((s) => s.isFavorite(productId));
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);
  const setContextStoreId = useAssistantStore((s) => s.setContextStoreId);

  const [lotId, setLotId] = useState<number | undefined>();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);

  const product = detail.data;
  const relatedQuery = useProductList({ categoryId: product?.categoryId });
  const relatedProducts = (relatedQuery.data?.pages[0]?.items ?? [])
    .filter((p) => p.id !== productId)
    .slice(0, 4);

  useEffect(() => {
    if (product?.storeId) {
      setContextStoreId(product.storeId);
      return () => setContextStoreId(undefined);
    }
  }, [product?.storeId, setContextStoreId]);

  if (detail.isLoading) return <LoadingView message="Đang tải thông tin sản phẩm…" />;
  if (detail.isError) return <ErrorView error={detail.error} onRetry={() => void detail.refetch()} />;
  if (!product) return <EmptyView title="Không tìm thấy sản phẩm" text="Sản phẩm này có thể đã bị xóa hoặc ngưng bán." />;

  const lot = product.lots.find((l) => l.id === lotId) ?? product.lots[0];
  const activeImage = product.images[activeImageIndex] || product.image;
  const currentPrice = lot?.price ?? product.price ?? product.originalPrice;
  const originalPrice = lot?.originalPrice ?? product.originalPrice;
  const discount = lot?.discount ?? product.discount ?? 0;
  const savings = originalPrice > currentPrice ? originalPrice - currentPrice : 0;
  const lotExpiryInfo = lot ? expiryTag(lot.expiry) : undefined;

  const store = stores.find((s) => s.id === product.storeId);

  const handleAddToCart = (andCheckout = false) => {
    if (!session) {
      router.push('/login');
      return;
    }
    if (session.role !== 'Buyer') {
      Alert.alert('Không thể mua hàng', 'Chỉ tài khoản người mua mới có thể thêm vào giỏ.');
      return;
    }
    if (!lot) {
      Alert.alert('Hết hàng', 'Sản phẩm hiện không còn lô nào bán được.');
      return;
    }

    addToCart.mutate(
      { lotId: lot.id, quantity },
      {
        onSuccess: () => {
          if (andCheckout) {
            router.push('/checkout');
          } else {
            Alert.alert('Thành công', 'Đã thêm sản phẩm vào giỏ hàng!', [
              { text: 'Tiếp tục xem', style: 'cancel' },
              { text: 'Vào giỏ hàng', onPress: () => router.push('/(tabs)/cart') },
            ]);
          }
        },
        onError: (e) => Alert.alert('Lỗi', e.message),
      },
    );
  };

  const handleShareFacebook = () => {
    const url = `http://localhost:3000/san-pham/${product.id}`;
    Linking.openURL(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`).catch(() => {
      void Share.share({ message: `Xem sản phẩm ${product.name} tại StillGood: ${url}`, url });
    });
  };

  const handleCopyLink = () => {
    const url = `http://localhost:3000/san-pham/${product.id}`;
    void Share.share({ message: `Xem sản phẩm ${product.name} tại StillGood: ${url}`, url });
    Alert.alert('Đã chia sẻ', 'Liên kết sản phẩm đã sẵn sàng chia sẻ.');
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Chi tiết sản phẩm',
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/(tabs)/cart')}
              accessibilityRole="button"
              accessibilityLabel={`Giỏ hàng, ${cartCount} sản phẩm`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: 'rgba(255, 255, 255, 0.18)',
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 4,
              }}
            >
              <Ionicons name="cart" size={22} color="#FFFFFF" />
              {cartCount > 0 && (
                <View
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: -2,
                    backgroundColor: colors.price,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 2,
                    borderWidth: 1.5,
                    borderColor: colors.primary,
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 9, fontFamily: fonts.bold }}>
                    {cartCount > 99 ? '99+' : cartCount}
                  </Text>
                </View>
              )}
            </Pressable>
          ),
        }}
      />

      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Hero Image with Discount, Expiry & Wishlist */}
          <View style={styles.heroBox}>
            <RemoteImage src={activeImage} style={styles.heroImage} />

            {/* Top-left: Wishlist button */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
              onPress={() => toggleFavorite(product.id)}
              style={styles.heroFavoriteBtn}
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={18}
                color={isFavorite ? colors.price : colors.textMuted}
              />
            </Pressable>

            {/* Top-right: Red discount badge */}
            {discount > 0 ? (
              <View style={styles.discountBadge}>
                <Text style={styles.discountText}>Giảm {Math.round(discount)}%</Text>
              </View>
            ) : null}

            {/* Bottom-left: Expiry overlay badge */}
            {lot ? (
              <View style={styles.expiryOverlay}>
                <ExpiryBadge expiry={lot.expiry} />
              </View>
            ) : null}
          </View>

          {/* Image Gallery Thumbnails */}
          {product.images.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbnailRow}
            >
              {product.images.map((img, idx) => (
                <Pressable
                  key={`${img}-${idx}`}
                  onPress={() => setActiveImageIndex(idx)}
                  style={[styles.thumbnail, idx === activeImageIndex && styles.thumbnailActive]}
                >
                  <RemoteImage src={img} style={styles.thumbnailImage} />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          {/* 2. Store Eyebrow & Address */}
          <Pressable
            style={styles.eyebrowBox}
            onPress={() => {
              if (product.storeId) {
                router.push({ pathname: '/store/[id]', params: { id: String(product.storeId) } });
              }
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={styles.storeEyebrow}>{store?.name || product.storeName || 'Cửa hàng đối tác'}</Text>
              <Ionicons name="chevron-forward" size={13} color={colors.primary} />
            </View>
            {store?.address ? (
              <View style={styles.storeAddressRow}>
                <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                <Text numberOfLines={1} style={styles.storeAddressText}>{store.address}</Text>
              </View>
            ) : null}
          </Pressable>

          {/* 3. Meta row: Category + Deal Temperature */}
          <View style={styles.metaRow}>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryText}>{product.category}</Text>
            </View>
            <DealTemperature discount={discount} expiryTone={lotExpiryInfo?.tone} />
          </View>

          {/* 4. Product Title */}
          <Text style={styles.productTitle}>{product.name}</Text>

          {/* 5. Rating & Sold Stats */}
          <View style={styles.statsRow}>
            <View style={styles.ratingBox}>
              <Ionicons name="star" size={15} color="#EAB308" />
              <Text style={styles.ratingScore}>{product.rating > 0 ? product.rating.toFixed(1) : '5.0'}</Text>
              <Text style={styles.ratingOutOf}>/5</Text>
            </View>
            <Text style={styles.dot}>·</Text>
            <Text style={styles.statCount}>
              {product.reviewCount > 0 ? `${product.reviewCount} đánh giá` : 'Chưa có đánh giá'}
            </Text>
            <Text style={styles.dot}>·</Text>
            <Text style={styles.statCount}>Đã bán {product.soldCount}</Text>
          </View>

          {/* 6. Price Card */}
          <View style={styles.priceCard}>
            <View style={styles.priceMainRow}>
              <Text style={styles.priceMain}>{money(currentPrice)}</Text>
              {originalPrice > currentPrice ? (
                <Text style={styles.priceOriginal}>{money(originalPrice)}</Text>
              ) : null}
            </View>
            {savings > 0 ? (
              <View style={styles.savingsPill}>
                <Text style={styles.savingsText}>Tiết kiệm {money(savings)}</Text>
              </View>
            ) : null}
            {product.unit ? (
              <Text style={styles.unitText}>Đơn vị tính: {product.unit}</Text>
            ) : null}
          </View>

          {/* 7. Lot Selection Section */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeading}>Chọn lô hàng</Text>
              <Text style={styles.lotCount}>{product.lots.length} lô khả dụng</Text>
            </View>

            {product.lots.length === 0 ? (
              <View style={styles.outOfStockBox}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.outOfStockText}>Chưa có lô hàng còn bán được.</Text>
              </View>
            ) : (
              product.lots.map((l) => {
                const isSelected = (lot?.id ?? product.lots[0]?.id) === l.id;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => {
                      setLotId(l.id);
                      setQuantity(1);
                    }}
                    style={[styles.lotCard, isSelected && styles.lotCardSelected]}
                  >
                    <View style={styles.lotRadio}>
                      <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                        {isSelected ? <View style={styles.radioInner} /> : null}
                      </View>
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.lotDate, isSelected && styles.lotDateSelected]}>
                        Hạn dùng: {formatLotExpiry(l)}
                      </Text>
                      <Text style={styles.lotStock}>
                        Còn {l.stock} sản phẩm · {money(l.price)}
                        {l.discount > 0 ? ` · −${Math.round(l.discount)}%` : ''}
                      </Text>
                    </View>
                    <View style={styles.lotBadgeWrapper}>
                      <ExpiryBadge expiry={l.expiry} compact />
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>

          {/* 8. Quantity & Stock Notice Row (Matching Web Screenshot 2) */}
          <View style={styles.buyRow}>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                style={[styles.stepperBtn, quantity <= 1 && styles.stepperBtnDisabled]}
                accessibilityLabel="Giảm số lượng"
              >
                <Ionicons name="remove" size={16} color={colors.text} />
              </Pressable>
              <Text style={styles.stepperValue}>{quantity}</Text>
              <Pressable
                onPress={() => setQuantity((q) => Math.min(lot?.stock ?? 99, q + 1))}
                disabled={quantity >= (lot?.stock ?? 1)}
                style={[styles.stepperBtn, quantity >= (lot?.stock ?? 1) && styles.stepperBtnDisabled]}
                accessibilityLabel="Tăng số lượng"
              >
                <Ionicons name="add" size={16} color={colors.text} />
              </Pressable>
            </View>

            {/* Stock status indicator */}
            {lot ? (
              <Text
                style={[
                  styles.stockStatusText,
                  lot.stock <= 5 && styles.stockStatusTextLow,
                ]}
              >
                {lot.stock <= 5 ? `Chỉ còn ${lot.stock} sản phẩm` : 'Còn hàng'}
              </Text>
            ) : null}

            <View style={{ flex: 1 }} />

            {/* Wishlist Heart Button beside stepper */}
            <Pressable
              onPress={() => toggleFavorite(product.id)}
              style={styles.heartButton}
              accessibilityLabel={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={20}
                color={isFavorite ? colors.price : colors.textMuted}
              />
            </Pressable>
          </View>

          {/* 9. Action Buttons Row (Matching Web Screenshot 2) */}
          <View style={styles.actionRow}>
            {/* Outline Button: Thêm vào giỏ hàng */}
            <Pressable
              onPress={() => handleAddToCart(false)}
              disabled={addToCart.isPending || !product.lots.length}
              style={[
                styles.addToCartBtn,
                (addToCart.isPending || !product.lots.length) && styles.btnDisabled,
              ]}
            >
              <Ionicons name="bag-outline" size={18} color={colors.primary} />
              <Text style={styles.addToCartBtnText}>Thêm vào giỏ hàng</Text>
            </Pressable>

            {/* Solid Button: Mua ngay */}
            <Pressable
              onPress={() => handleAddToCart(true)}
              disabled={addToCart.isPending || !product.lots.length}
              style={[
                styles.buyNowBtn,
                (addToCart.isPending || !product.lots.length) && styles.btnDisabled,
              ]}
            >
              <Text style={styles.buyNowBtnText}>Mua ngay</Text>
            </Pressable>
          </View>

          {/* 10. Share Row (Matching Web Screenshot 2) */}
          <View style={styles.shareRow}>
            <Text style={styles.shareLabel}>Chia sẻ:</Text>
            <Pressable onPress={handleShareFacebook} style={styles.shareLink}>
              <Text style={styles.shareLinkText}>Facebook</Text>
            </Pressable>
            <Pressable onPress={handleCopyLink} style={styles.shareCopyLink}>
              <Ionicons name="link-outline" size={14} color={colors.primary} />
              <Text style={styles.shareCopyLinkText}>Sao chép liên kết</Text>
            </Pressable>
          </View>

          {/* 11. Guarantee Trust Badges Box (Matching Web Screenshot 2) */}
          <View style={styles.trustBadgesBox}>
            <View style={styles.trustBadgeItem}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
              <Text style={styles.trustBadgeText}>
                Hạn dùng minh bạch, kiểm tra trước khi nhận hàng.
              </Text>
            </View>
            <View style={styles.trustBadgeItem}>
              <Ionicons name="arrow-undo-outline" size={18} color={colors.primary} />
              <Text style={styles.trustBadgeText}>
                Hoàn tiền nếu sản phẩm sai mô tả.
              </Text>
            </View>
            <View style={styles.trustBadgeItem}>
              <Ionicons name="car-outline" size={18} color={colors.primary} />
              <Text style={styles.trustBadgeText}>
                Giao tận nơi hoặc nhận tại cửa hàng.
              </Text>
            </View>
          </View>

          {/* 12. Store Info Card (Matching Web Screenshot 2) */}
          <View style={styles.storeCardPanel}>
            <View style={styles.storeAvatarBox}>
              {store?.image ? (
                <RemoteImage src={store.image} style={styles.storeAvatar} />
              ) : (
                <View style={styles.storeAvatarFallback}>
                  <Ionicons name="storefront" size={24} color={colors.primary} />
                </View>
              )}
            </View>
            <View style={styles.storeInfoBox}>
              <View style={styles.storeNameLine}>
                <Ionicons name="storefront-outline" size={15} color={colors.text} />
                <Text numberOfLines={2} style={styles.storeCardTitle}>
                  {store?.name || product.storeName || 'Cửa hàng đối tác'}
                </Text>
              </View>
              <View style={styles.storeMetaLine}>
                <Ionicons name="cube-outline" size={13} color={colors.textMuted} />
                <Text style={styles.storeMetaText}>
                  {store?.productCount ?? 0} sản phẩm
                </Text>
              </View>
              <View style={styles.storeMetaLine}>
                <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
                <Text style={styles.storeMetaText}>Tham gia 14/10/2026</Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                if (product.storeId) {
                  router.push({ pathname: '/store/[id]', params: { id: String(product.storeId) } });
                } else {
                  router.push('/(tabs)');
                }
              }}
              style={styles.storeVisitBtn}
            >
              <Text style={styles.storeVisitBtnText}>Xem cửa hàng</Text>
            </Pressable>
          </View>

          {/* 13. Specifications Panel ("Thông tin sản phẩm") (Matching Web Screenshot 2) */}
          <View style={styles.specPanel}>
            <Text style={styles.panelHeading}>Thông tin sản phẩm</Text>
            <View style={styles.specTable}>
              {product.brand ? (
                <View style={styles.specRow}>
                  <Text style={styles.specKey}>Thương hiệu</Text>
                  <Text style={styles.specVal}>{product.brand}</Text>
                </View>
              ) : null}
              <View style={styles.specRow}>
                <Text style={styles.specKey}>Danh mục</Text>
                <Text style={styles.specVal}>{product.category}</Text>
              </View>
              {product.unit ? (
                <View style={styles.specRow}>
                  <Text style={styles.specKey}>Đơn vị tính</Text>
                  <Text style={styles.specVal}>{product.unit}</Text>
                </View>
              ) : null}
              <View style={[styles.specRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.specKey}>Cửa hàng</Text>
                <Text style={styles.specVal}>{store?.name || product.storeName || 'Cửa hàng đối tác'}</Text>
              </View>
            </View>
          </View>

          {/* 14. Description Panel ("Mô tả sản phẩm") */}
          <View style={styles.specPanel}>
            <Text style={styles.panelHeading}>Mô tả sản phẩm</Text>
            <Text style={styles.descContent}>
              {product.description || 'Người bán chưa cập nhật mô tả chi tiết cho sản phẩm này.'}
            </Text>
          </View>

          {/* 15. Reviews Section ("Đánh giá từ người đã mua") (Matching Web Screenshot 1) */}
          <ProductReviews productId={product.id} />

          {/* 16. Related Products Section ("SẢN PHẨM CÙNG LOẠI") (Matching Web Screenshot 1) */}
          <View style={styles.relatedSection}>
            <View style={styles.relatedHeadingBox}>
              <Text style={styles.relatedEyebrow}>CÓ THỂ BẠN CŨNG THÍCH</Text>
              <Text style={styles.relatedTitle}>SẢN PHẨM CÙNG LOẠI</Text>
            </View>

            {relatedProducts.length > 0 ? (
              <View style={styles.relatedGrid}>
                {Array.from({ length: Math.ceil(relatedProducts.length / 2) }, (_, rowIndex) => {
                  const first = relatedProducts[rowIndex * 2];
                  const second = relatedProducts[rowIndex * 2 + 1];
                  if (!first) return null;
                  return (
                    <View key={rowIndex} style={styles.relatedRow}>
                      <View style={styles.relatedCol}>
                        <ProductCard product={first} />
                      </View>
                      {second ? (
                        <View style={styles.relatedCol}>
                          <ProductCard product={second} />
                        </View>
                      ) : (
                        <View style={styles.relatedCol} />
                      )}
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.emptyRelatedText}>Chưa có sản phẩm cùng loại đang bán.</Text>
            )}
          </View>
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 16,
    paddingBottom: 90,
  },
  heroBox: {
    position: 'relative',
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#F3F5F4',
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroFavoriteBtn: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
    zIndex: 2,
  },
  discountBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: colors.price,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderBottomLeftRadius: 10,
  },
  discountText: {
    fontFamily: fonts.black,
    fontSize: 12,
    color: '#FFFFFF',
  },
  expiryOverlay: {
    position: 'absolute',
    left: 10,
    bottom: 10,
  },
  thumbnailRow: {
    flexDirection: 'row',
    gap: 8,
  },
  thumbnail: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  thumbnailActive: {
    borderColor: colors.primary,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  eyebrowBox: {
    gap: 2,
  },
  storeEyebrow: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  storeAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  storeAddressText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
  },
  categoryText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.primary,
  },
  productTitle: {
    fontFamily: fonts.black,
    fontSize: 20,
    color: colors.text,
    lineHeight: 28,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingScore: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  ratingOutOf: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  dot: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  statCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMuted,
  },
  priceCard: {
    backgroundColor: colors.surface,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  priceMainRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  priceMain: {
    fontFamily: fonts.black,
    fontSize: 24,
    color: colors.price,
  },
  priceOriginal: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textLight,
    textDecorationLine: 'line-through',
  },
  savingsPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  savingsText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
  },
  unitText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionHeading: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  lotCount: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  outOfStockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  outOfStockText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  lotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lotCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  lotRadio: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: colors.primary,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: colors.primary,
  },
  lotDate: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  lotDateSelected: {
    color: colors.primaryDark,
  },
  lotStock: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  lotBadgeWrapper: {
    alignSelf: 'center',
  },
  buyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: '#FFFFFF',
  },
  stepperBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.35,
  },
  stepperValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    minWidth: 32,
    textAlign: 'center',
    color: colors.text,
  },
  stockStatusText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  stockStatusTextLow: {
    color: colors.danger,
  },
  heartButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  addToCartBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: '#FFFFFF',
  },
  addToCartBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  buyNowBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  buyNowBtnText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.5,
  },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  shareLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  shareLink: {
    paddingVertical: 2,
  },
  shareLinkText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primary,
  },
  shareCopyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  shareCopyLinkText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primary,
  },
  trustBadgesBox: {
    backgroundColor: '#F8FAF8',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  trustBadgeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  trustBadgeText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text,
    flex: 1,
    lineHeight: 18,
  },
  storeCardPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  storeAvatarBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  storeAvatar: {
    width: '100%',
    height: '100%',
  },
  storeAvatarFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeInfoBox: {
    flex: 1,
    gap: 3,
  },
  storeNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  storeCardTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
    flex: 1,
  },
  storeMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  storeMetaText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  storeVisitBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
  },
  storeVisitBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.primary,
  },
  specPanel: {
    backgroundColor: colors.surface,
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  panelHeading: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  specTable: {
    gap: 8,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  specKey: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  specVal: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
    textAlign: 'right',
  },
  descContent: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    lineHeight: 20,
  },
  relatedSection: {
    gap: 12,
    marginTop: 6,
  },
  relatedHeadingBox: {
    gap: 2,
  },
  relatedEyebrow: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.primary,
    letterSpacing: 0.5,
  },
  relatedTitle: {
    fontFamily: fonts.black,
    fontSize: 18,
    color: colors.primary,
  },
  relatedGrid: {
    gap: 12,
  },
  relatedRow: {
    flexDirection: 'row',
    gap: 12,
  },
  relatedCol: {
    flex: 1,
  },
  emptyRelatedText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
});
