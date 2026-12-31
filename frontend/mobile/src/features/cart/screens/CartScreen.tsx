import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSessionStore } from '@/core/auth/sessionStore';
import { ProductCard } from '@/features/products/components/ProductCard';
import { useProductList } from '@/features/products/hooks/useProducts';
import { useStores } from '@/features/stores/hooks/useStores';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { ExpiryBadge } from '@/shared/ui/ExpiryBadge';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { money } from '@/shared/utils/format';

import { useCart, useRemoveCartItem, useSetCartQuantity } from '../hooks/useCart';
import { groupByStore } from '../mappers/cartMappers';

export function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const session = useSessionStore((s) => s.session);

  const cart = useCart();
  const setQuantity = useSetCartQuantity();
  const remove = useRemoveCartItem();

  const storesQuery = useStores();
  const stores = storesQuery.data;
  const groups = useMemo(
    () => groupByStore(cart.data?.lines ?? [], stores ?? []),
    [cart.data?.lines, stores]
  );

  // Recommendations: products not in cart
  const productListQuery = useProductList({});
  const allProducts = useMemo(
    () => productListQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [productListQuery.data]
  );
  const recommendations = useMemo(() => {
    const cartLines = cart.data?.lines ?? [];
    return allProducts
      .filter((p) => !cartLines.some((x) => x.storeId === p.storeId && x.name === p.name))
      .slice(0, 6);
  }, [allProducts, cart.data?.lines]);

  // Selection state
  const [deselectedLotIds, setDeselectedLotIds] = useState<number[]>([]);
  const allLotIds = useMemo(
    () => cart.data?.lines.map((l) => l.lotId) ?? [],
    [cart.data]
  );
  const selectedLotIds = useMemo(
    () => allLotIds.filter((id) => !deselectedLotIds.includes(id)),
    [allLotIds, deselectedLotIds]
  );

  const toggleSelectLot = (lotId: number) => {
    setDeselectedLotIds((prev) =>
      prev.includes(lotId) ? prev.filter((id) => id !== lotId) : [...prev, lotId]
    );
  };

  const toggleSelectStore = (lotIds: number[]) => {
    const allSelected = lotIds.every((id) => selectedLotIds.includes(id));
    if (allSelected) {
      setDeselectedLotIds((prev) => Array.from(new Set([...prev, ...lotIds])));
    } else {
      setDeselectedLotIds((prev) => prev.filter((id) => !lotIds.includes(id)));
    }
  };

  const toggleSelectAll = () => {
    if (selectedLotIds.length === allLotIds.length && allLotIds.length > 0) {
      setDeselectedLotIds(allLotIds);
    } else {
      setDeselectedLotIds([]);
    }
  };

  const failure = (e: Error) => Alert.alert('Lỗi cập nhật giỏ hàng', e.message);

  // 1. Not logged in state matching web
  if (!session) {
    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.centerContainer}>
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="cart-outline" size={48} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Bạn chưa đăng nhập</Text>
            <Text style={styles.emptyDetail}>
              Vui lòng đăng nhập để xem các món đồ trong giỏ hàng của bạn.
            </Text>
            <Pressable
              style={styles.primaryCta}
              onPress={() => router.push('/login')}
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText}>Đăng nhập ngay</Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  // 2. Loading state
  if (cart.isLoading) {
    return <LoadingView message="Đang tải giỏ hàng…" />;
  }

  // 3. Error state
  if (cart.isError) {
    return (
      <ErrorView
        error={cart.error}
        onRetry={() => void cart.refetch()}
      />
    );
  }

  // 4. Empty cart state matching web
  const cartLines = cart.data?.lines ?? [];
  if (cartLines.length === 0) {
    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.centerContainer}>
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="cart-outline" size={48} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>Giỏ hàng còn trống</Text>
            <Text style={styles.emptyDetail}>
              Khám phá những món đồ tốt với mức giá nhẹ hơn.
            </Text>
            <Pressable
              style={styles.primaryCta}
              onPress={() => router.push('/')}
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText}>Khám phá ưu đãi</Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Check if any selected item is unavailable
  const hasUnavailableSelected = cartLines.some(
    (x) => selectedLotIds.includes(x.lotId) && !x.available
  );

  // Selected subtotal
  const selectedLines = cartLines.filter(
    (l) => selectedLotIds.includes(l.lotId) && l.available
  );
  const selectedTotal = selectedLines.reduce(
    (acc, l) => acc + l.price * l.quantity,
    0
  );

  const isAllSelected =
    cartLines.length > 0 && selectedLotIds.length === cartLines.length;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          { paddingBottom: 110 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Warning banner when unavailable products are selected */}
        {hasUnavailableSelected && (
          <View style={styles.warningBanner}>
            <Ionicons name="alert-circle" size={18} color="#B91C1C" />
            <Text style={styles.warningBannerText}>
              Có sản phẩm đã chọn không còn đủ điều kiện bán. Bỏ chọn hoặc xóa trước khi tiếp tục.
            </Text>
          </View>
        )}

        {/* Main Cart Panel */}
        <View style={styles.cartPanel}>
          {groups.map((group, groupIndex) => {
            const groupLotIds = group.lines.map((x) => x.lotId);
            const groupSelectedCount = group.lines.filter((x) =>
              selectedLotIds.includes(x.lotId)
            ).length;
            const isGroupAllSelected =
              groupSelectedCount === group.lines.length;

            return (
              <View
                key={group.storeId}
                style={[
                  styles.storeGroup,
                  groupIndex > 0 && styles.storeGroupBorder,
                ]}
              >
                {/* Store Header */}
                <View style={styles.storeHeader}>
                  <Pressable
                    style={styles.checkboxTouch}
                    onPress={() => toggleSelectStore(groupLotIds)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name={isGroupAllSelected ? 'checkbox' : 'square-outline'}
                      size={20}
                      color={isGroupAllSelected ? colors.primary : colors.textMuted}
                    />
                  </Pressable>

                  <View style={styles.storeInfoCol}>
                    <Pressable
                      style={styles.storeNameRow}
                      onPress={() => {
                        router.push('/');
                      }}
                    >
                      <Ionicons name="storefront" size={15} color={colors.primary} />
                      <Text numberOfLines={1} style={styles.storeNameText}>
                        {group.storeName}
                      </Text>
                      <Ionicons name="chevron-forward" size={13} color={colors.textMuted} />
                    </Pressable>

                    {group.storeAddress ? (
                      <View style={styles.storeAddressRow}>
                        <Ionicons name="location-outline" size={12} color={colors.textMuted} />
                        <Text numberOfLines={1} style={styles.storeAddressText}>
                          {group.storeAddress}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Items in Store Group */}
                <View style={styles.linesList}>
                  {group.lines.map((line) => {
                    const isSelected = selectedLotIds.includes(line.lotId);
                    const isAvailable = line.available;

                    return (
                      <View
                        key={line.lotId}
                        style={[
                          styles.cartLine,
                          !isAvailable && styles.cartLineUnavailable,
                        ]}
                      >
                        {/* Checkbox */}
                        <Pressable
                          disabled={!isAvailable}
                          onPress={() => toggleSelectLot(line.lotId)}
                          style={styles.itemCheckboxTouch}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Ionicons
                            name={
                              !isAvailable
                                ? 'close-circle-outline'
                                : isSelected
                                ? 'checkbox'
                                : 'square-outline'
                            }
                            size={20}
                            color={
                              !isAvailable
                                ? colors.borderStrong
                                : isSelected
                                ? colors.primary
                                : colors.textMuted
                            }
                          />
                        </Pressable>

                        {/* Thumbnail */}
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/product/[id]',
                              params: { id: String(line.productId) },
                            })
                          }
                          style={styles.thumbWrapper}
                        >
                          <RemoteImage src={line.image} style={styles.lineThumb} />
                        </Pressable>

                        {/* Product Info */}
                        <View style={styles.lineDetails}>
                          <View style={styles.titleRow}>
                            <Pressable
                              onPress={() =>
                                router.push({
                                  pathname: '/product/[id]',
                                  params: { id: String(line.productId) },
                                })
                              }
                              style={styles.titlePressable}
                            >
                              <Text numberOfLines={2} style={styles.lineTitle}>
                                {line.name}
                              </Text>
                            </Pressable>

                            <Pressable
                              onPress={() =>
                                Alert.alert(
                                  'Xóa sản phẩm',
                                  `Bạn có chắc muốn xóa "${line.name}" khỏi giỏ hàng?`,
                                  [
                                    { text: 'Hủy', style: 'cancel' },
                                    {
                                      text: 'Xóa',
                                      style: 'destructive',
                                      onPress: () =>
                                        remove.mutate(line.lotId, { onError: failure }),
                                    },
                                  ]
                                )
                              }
                              style={styles.deleteIconBtn}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              accessibilityLabel={`Xóa ${line.name}`}
                            >
                              <Ionicons
                                name="trash-outline"
                                size={17}
                                color={colors.textMuted}
                              />
                            </Pressable>
                          </View>

                          <View style={styles.metaRow}>
                            <Text style={styles.lotCode}>Lô #{line.lotId}</Text>
                            <ExpiryBadge expiry={line.expiry} compact />
                          </View>

                          {/* Price & Discount */}
                          <View style={styles.priceRow}>
                            <Text style={styles.unitPrice}>{money(line.price)}</Text>
                            {line.originalPrice > line.price ? (
                              <Text style={styles.originalPrice}>
                                {money(line.originalPrice)}
                              </Text>
                            ) : null}
                            {line.discount > 0 ? (
                              <View style={styles.discountBadge}>
                                <Text style={styles.discountText}>
                                  −{Math.round(line.discount)}%
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          {/* Unavailable Notice */}
                          {!isAvailable && (
                            <View style={styles.unavailableWarning}>
                              <Ionicons
                                name="alert-circle"
                                size={12}
                                color={colors.danger}
                              />
                              <Text style={styles.unavailableWarningText}>
                                Sản phẩm không còn đủ điều kiện bán
                              </Text>
                            </View>
                          )}

                          {/* Bottom Row: Quantity Stepper, Subtotal */}
                          <View style={styles.lineActionsRow}>
                            {/* Quantity Stepper */}
                            <View style={styles.stepperContainer}>
                              <Pressable
                                accessibilityLabel="Giảm số lượng"
                                disabled={line.quantity <= 1 || !isAvailable}
                                onPress={() =>
                                  setQuantity.mutate(
                                    { lotId: line.lotId, quantity: line.quantity - 1 },
                                    { onError: failure }
                                  )
                                }
                                style={[
                                  styles.stepperBtn,
                                  (line.quantity <= 1 || !isAvailable) &&
                                    styles.stepperBtnDisabled,
                                ]}
                              >
                                <Ionicons
                                  name="remove"
                                  size={13}
                                  color={
                                    line.quantity <= 1 || !isAvailable
                                      ? colors.borderStrong
                                      : colors.text
                                  }
                                />
                              </Pressable>

                              <Text style={styles.stepperQuantity}>
                                {line.quantity}
                              </Text>

                              <Pressable
                                accessibilityLabel="Tăng số lượng"
                                disabled={!isAvailable}
                                onPress={() =>
                                  setQuantity.mutate(
                                    { lotId: line.lotId, quantity: line.quantity + 1 },
                                    { onError: failure }
                                  )
                                }
                                style={[
                                  styles.stepperBtn,
                                  !isAvailable && styles.stepperBtnDisabled,
                                ]}
                              >
                                <Ionicons
                                  name="add"
                                  size={13}
                                  color={!isAvailable ? colors.borderStrong : colors.text}
                                />
                              </Pressable>
                            </View>

                            {/* Subtotal */}
                            <View style={styles.subtotalBlock}>
                              <Text style={styles.subtotalLabel}>Thành tiền:</Text>
                              <Text style={styles.subtotalPrice}>
                                {money(line.price * line.quantity)}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}

          {/* Continue Shopping Link matching web */}
          <Pressable
            style={styles.continueShoppingRow}
            onPress={() => router.push('/')}
          >
            <Ionicons name="arrow-back" size={15} color={colors.primary} />
            <Text style={styles.continueShoppingText}>Tiếp tục mua sắm</Text>
          </Pressable>
        </View>

        {/* Recommendations Section matching web */}
        {recommendations.length > 0 && (
          <View style={styles.recommendationsSection}>
            <View style={styles.recommendationsHeading}>
              <Ionicons name="sparkles" size={16} color={colors.primary} />
              <Text style={styles.recommendationsTitle}>Có thể bạn cũng thích</Text>
            </View>

            <View style={styles.recommendationsGrid}>
              {recommendations.map((p) => (
                <View key={p.id} style={styles.productCol}>
                  <ProductCard product={p} />
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Sticky Bottom Summary Bar matching web .cart-summary-bar */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* Left: Select all */}
        <Pressable style={styles.bottomSelectAllRow} onPress={toggleSelectAll}>
          <Ionicons
            name={isAllSelected ? 'checkbox' : 'square-outline'}
            size={20}
            color={isAllSelected ? colors.primary : colors.textMuted}
          />
          <Text style={styles.bottomSelectAllText}>
            Tất cả ({cartLines.length})
          </Text>
        </Pressable>

        {/* Right: Total + Checkout Button */}
        <View style={styles.bottomRight}>
          <View style={styles.bottomTotalCol}>
            <Text style={styles.bottomTotalLabel}>Tổng thanh toán</Text>
            <Text style={styles.bottomTotalPrice}>{money(selectedTotal)}</Text>
          </View>

          <Pressable
            style={[
              styles.checkoutBtn,
              (selectedLines.length === 0 ||
                hasUnavailableSelected ||
                setQuantity.isPending ||
                remove.isPending) &&
                styles.checkoutBtnDisabled,
            ]}
            disabled={
              selectedLines.length === 0 ||
              hasUnavailableSelected ||
              setQuantity.isPending ||
              remove.isPending
            }
            onPress={() => router.push('/checkout')}
            accessibilityRole="button"
          >
            <Ionicons name="lock-closed" size={14} color="#FFFFFF" />
            <Text style={styles.checkoutBtnText}>Thanh toán</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  scrollContainer: {
    padding: 12,
  },
  centerContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 28,
    alignItems: 'center',
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  emptyDetail: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  primaryCtaText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  warningBannerText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#991B1B',
    lineHeight: 17,
  },
  cartPanel: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  storeGroup: {
    paddingVertical: 4,
  },
  storeGroupBorder: {
    borderTopWidth: 2,
    borderTopColor: colors.border,
    marginTop: 14,
    paddingTop: 14,
  },
  storeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  checkboxTouch: {
    padding: 2,
  },
  storeInfoCol: {
    flex: 1,
    gap: 2,
  },
  storeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  storeNameText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  storeAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  storeAddressText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  linesList: {
    paddingTop: 6,
  },
  cartLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  cartLineUnavailable: {
    opacity: 0.55,
  },
  itemCheckboxTouch: {
    paddingTop: 18,
    paddingRight: 2,
  },
  thumbWrapper: {
    paddingTop: 2,
  },
  lineThumb: {
    width: 68,
    height: 68,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  lineDetails: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  titlePressable: {
    flex: 1,
  },
  lineTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  deleteIconBtn: {
    padding: 3,
    marginTop: -1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lotCode: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  unitPrice: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  originalPrice: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  discountBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  discountText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.price,
  },
  unavailableWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  unavailableWarningText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: colors.danger,
  },
  lineActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 8,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    height: 28,
  },
  stepperBtn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.35,
  },
  stepperQuantity: {
    fontFamily: fonts.bold,
    fontSize: 12,
    minWidth: 24,
    textAlign: 'center',
    color: colors.text,
  },
  subtotalBlock: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  subtotalLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  subtotalPrice: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  deleteBtnText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.danger,
  },
  continueShoppingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 14,
    paddingBottom: 4,
  },
  continueShoppingText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.primary,
  },
  recommendationsSection: {
    marginTop: 20,
    marginBottom: 10,
  },
  recommendationsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  recommendationsTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  recommendationsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  productCol: {
    width: '48.5%',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 14,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 6,
  },
  bottomSelectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bottomSelectAllText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
  },
  bottomRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bottomTotalCol: {
    alignItems: 'flex-end',
  },
  bottomTotalLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textMuted,
  },
  bottomTotalPrice: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.primary,
  },
  checkoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  checkoutBtnDisabled: {
    backgroundColor: colors.borderStrong,
  },
  checkoutBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
});
