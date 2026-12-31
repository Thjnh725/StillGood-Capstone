import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCart } from '@/features/cart/hooks/useCart';
import { useNotifications } from '@/features/notifications/hooks/useNotifications';
import { StoresView } from '@/features/stores/components/StoresView';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { EmptyView, ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { StillGoodBrand } from '@/shared/ui/StillGoodBrand';

import { ProductCard } from '../components/ProductCard';
import { useCategories, useProductList } from '../hooks/useProducts';

type SortOption = 'featured' | 'latest' | 'discount' | 'price';
type NavTabId = 'explore' | 'deals' | 'stores';

const NAV_TABS: { id: NavTabId; label: string }[] = [
  { id: 'explore', label: 'Khám phá' },
  { id: 'deals', label: 'Săn Deal Hot 🔥' },
  { id: 'stores', label: 'Cửa hàng đối tác' },
];

function getCategoryIcon(name: string): { icon: React.ComponentProps<typeof Ionicons>['name']; color: string } {
  const lower = name.toLowerCase();
  if (lower.includes('tất cả')) return { icon: 'grid-outline', color: colors.primary };
  if (lower.includes('rau') || lower.includes('củ') || lower.includes('trái') || lower.includes('hoa quả')) {
    return { icon: 'leaf-outline', color: '#16A34A' };
  }
  if (lower.includes('thịt') || lower.includes('bò') || lower.includes('heo') || lower.includes('gà')) {
    return { icon: 'restaurant-outline', color: '#DC2626' };
  }
  if (lower.includes('cá') || lower.includes('hải sản') || lower.includes('tôm')) {
    return { icon: 'water-outline', color: '#0284C7' };
  }
  if (lower.includes('sữa') || lower.includes('trứng') || lower.includes('bơ')) {
    return { icon: 'nutrition-outline', color: '#EAB308' };
  }
  if (lower.includes('bánh') || lower.includes('kẹo') || lower.includes('ngọt')) {
    return { icon: 'fast-food-outline', color: '#D97706' };
  }
  if (lower.includes('uống') || lower.includes('nước') || lower.includes('cà phê') || lower.includes('trà')) {
    return { icon: 'cafe-outline', color: '#0D9488' };
  }
  if (lower.includes('hộp') || lower.includes('khô') || lower.includes('mì')) {
    return { icon: 'cube-outline', color: '#EA580C' };
  }
  return { icon: 'bag-handle-outline', color: colors.primary };
}

export function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [activeNavTab, setActiveNavTab] = useState<NavTabId>('explore');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [sort, setSort] = useState<SortOption>('featured');
  const [onlyDeals, setOnlyDeals] = useState(false);

  const cartQuery = useCart();
  const cartCount = cartQuery.data?.lines.reduce((acc, l) => acc + l.quantity, 0) ?? 0;

  const notifsQuery = useNotifications();
  const unreadNotifs = notifsQuery.data?.unread ?? 0;

  const handleSelectNavTab = (tabId: NavTabId) => {
    setActiveNavTab(tabId);
    if (tabId === 'explore') {
      setOnlyDeals(false);
      setSort('featured');
    } else if (tabId === 'deals') {
      setOnlyDeals(false);
      setSort('discount');
    }
  };

  const categories = useCategories();
  const query = useProductList({ search, categoryId });

  const rawItems = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  // Client-side filtering & sorting matching web catalog-grid.tsx
  const items = useMemo(() => {
    let list = [...rawItems];
    if (onlyDeals) {
      const hasDeepDeals = rawItems.some((p) => (p.discount ?? 0) >= 40);
      list = list.filter((p) => (p.discount ?? 0) >= (hasDeepDeals ? 40 : 1));
    }
    if (sort === 'discount') {
      list.sort((a, b) => (b.discount ?? 0) - (a.discount ?? 0));
    } else if (sort === 'price') {
      list.sort((a, b) => (a.price ?? a.originalPrice) - (b.price ?? b.originalPrice));
    } else if (sort === 'latest') {
      list.sort((a, b) => b.id - a.id);
    }
    return list;
  }, [rawItems, onlyDeals, sort]);

  const hasActiveFilters = Boolean(search || categoryId || onlyDeals || sort !== 'featured');

  const resetFilters = () => {
    setText('');
    setSearch('');
    setCategoryId(undefined);
    setSort('featured');
    setOnlyDeals(false);
    setActiveNavTab('explore');
  };

  const headerComponent = (
    <View style={styles.headerContainer}>
      {/* 1. Promo Hero Banner */}
      {!search && (
        <View style={styles.promoBanner}>
          <View style={styles.promoBadge}>
            <Ionicons name="flame" size={13} color="#1F2937" />
            <Text style={styles.promoBadgeText}>Săn deal cận hạn hot nhất hôm nay</Text>
          </View>
          <Text style={styles.promoTitle}>
            Tiết kiệm đến <Text style={styles.promoHighlight}>50%</Text>
            {'\n'}Thực phẩm chuẩn ngon, an toàn
          </Text>
          <Text style={styles.promoSubtitle}>
            Minh bạch hạn dùng từng lô hàng. Giảm lãng phí thực phẩm mỗi ngày.
          </Text>

          <View style={styles.promoActionRow}>
            <Pressable
              style={styles.promoCta}
              onPress={() => {
                setActiveNavTab('deals');
                setOnlyDeals(false);
                setSort('discount');
              }}
            >
              <Text style={styles.promoCtaText}>Săn Deal Ngay</Text>
              <Ionicons name="arrow-forward" size={14} color="#1F2937" />
            </Pressable>

            <View style={styles.promoNote}>
              <Ionicons name="sparkles" size={13} color="#D5EFE1" />
              <Text style={styles.promoNoteText}>Cập nhật giá theo giờ</Text>
            </View>
          </View>
        </View>
      )}

      {/* 2. Cam kết chất lượng (Service strip) */}
      {!search && (
        <View style={styles.serviceStrip}>
          <View style={styles.serviceItem}>
            <Ionicons name="shield-checkmark" size={18} color={colors.primary} />
            <View>
              <Text style={styles.serviceTitle}>Hạn dùng minh bạch</Text>
              <Text style={styles.serviceDetail}>Rõ ngày từng lô</Text>
            </View>
          </View>
          <View style={styles.serviceDivider} />
          <View style={styles.serviceItem}>
            <Ionicons name="pricetag" size={18} color={colors.primary} />
            <View>
              <Text style={styles.serviceTitle}>Giá giảm sâu</Text>
              <Text style={styles.serviceDetail}>Tiết kiệm 30-70%</Text>
            </View>
          </View>
        </View>
      )}

      {/* 3. Danh mục sản phẩm (Category Circles) */}
      <View style={styles.categorySection}>
        <View style={styles.sectionTitleRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="apps" size={16} color={colors.primary} />
            <Text style={styles.sectionTitle}>Danh mục sản phẩm</Text>
          </View>
          <Text style={styles.sectionSubtitle}>Chọn danh mục ưu đãi</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {[{ id: undefined, name: 'Tất cả' }, ...(categories.data ?? [])].map((item) => {
            const isSelected = item.id === categoryId;
            const { icon, color } = getCategoryIcon(item.name);
            return (
              <Pressable
                key={String(item.id ?? 'all')}
                onPress={() => setCategoryId(item.id)}
                style={[styles.categoryCard, isSelected && styles.categoryCardSelected]}
              >
                <View
                  style={[
                    styles.categoryIconCircle,
                    { backgroundColor: isSelected ? colors.primary : colors.primarySoft },
                  ]}
                >
                  <Ionicons name={icon} size={22} color={isSelected ? '#FFFFFF' : color} />
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.categoryName, isSelected && styles.categoryNameSelected]}
                >
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* 4. Section Heading & Sort / Filter Bar */}
      <View style={styles.listingSection}>
        <View style={styles.listingHeadingRow}>
          <Text style={styles.listingHeading}>
            {search
              ? `Kết quả cho "${search}"`
              : activeNavTab === 'deals'
                ? 'Săn Deal Cận Hạn Hot Nhất 🔥'
                : 'Ưu đãi nổi bật hôm nay'}
          </Text>
          <View style={styles.countBadge}>
            <Text style={styles.countText}>{items.length} sản phẩm</Text>
          </View>
        </View>

        {/* Sort Pills Row */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortBar}>
          <Pressable
            style={[styles.sortPill, sort === 'featured' && styles.sortPillActive]}
            onPress={() => {
              setSort('featured');
              if (activeNavTab === 'deals') setActiveNavTab('explore');
            }}
          >
            <Ionicons name="sparkles" size={13} color={sort === 'featured' ? '#FFF' : colors.text} />
            <Text style={[styles.sortPillText, sort === 'featured' && styles.sortPillTextActive]}>
              Nổi bật
            </Text>
          </Pressable>

          <Pressable
            style={[styles.sortPill, sort === 'discount' && styles.sortPillActive]}
            onPress={() => {
              setSort('discount');
              setActiveNavTab('deals');
            }}
          >
            <Ionicons name="flame" size={13} color={sort === 'discount' ? '#FFF' : colors.text} />
            <Text style={[styles.sortPillText, sort === 'discount' && styles.sortPillTextActive]}>
              Giảm nhiều nhất 🔥
            </Text>
          </Pressable>

          <Pressable
            style={[styles.sortPill, sort === 'latest' && styles.sortPillActive]}
            onPress={() => setSort('latest')}
          >
            <Ionicons name="time-outline" size={13} color={sort === 'latest' ? '#FFF' : colors.text} />
            <Text style={[styles.sortPillText, sort === 'latest' && styles.sortPillTextActive]}>
              Mới nhất
            </Text>
          </Pressable>

          <Pressable
            style={[styles.sortPill, sort === 'price' && styles.sortPillActive]}
            onPress={() => setSort('price')}
          >
            <Ionicons name="trending-down" size={13} color={sort === 'price' ? '#FFF' : colors.text} />
            <Text style={[styles.sortPillText, sort === 'price' && styles.sortPillTextActive]}>
              Giá thấp → cao
            </Text>
          </Pressable>

          <Pressable
            style={[styles.filterPill, onlyDeals && styles.filterPillActive]}
            onPress={() => setOnlyDeals(!onlyDeals)}
          >
            <Ionicons name="options-outline" size={13} color={onlyDeals ? '#FFF' : colors.text} />
            <Text style={[styles.filterPillText, onlyDeals && styles.filterPillTextActive]}>
              Giảm từ 40%
            </Text>
          </Pressable>

          {hasActiveFilters ? (
            <Pressable style={styles.resetBtn} onPress={resetFilters}>
              <Ionicons name="close-circle" size={14} color={colors.danger} />
              <Text style={styles.resetBtnText}>Xóa lọc</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      {/* Top Header Bar: Green Gradient with Logo, Location & Search */}
      <View style={[styles.topHeader, { paddingTop: Math.max(insets.top + 8, 14) }]}>
        <View style={styles.brandRow}>
          <StillGoodBrand size={24} />
          <View style={styles.headerRightActions}>
            <View style={styles.locationPill}>
              <Ionicons name="location" size={12} color="#FFFFFF" />
              <Text style={styles.locationText}>TP. Hồ Chí Minh</Text>
            </View>

            <Pressable
              style={styles.cartIconButton}
              onPress={() => router.push('/notifications')}
              accessibilityRole="button"
              accessibilityLabel={`Thông báo${unreadNotifs > 0 ? `, ${unreadNotifs} chưa đọc` : ''}`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons
                name={unreadNotifs > 0 ? 'notifications' : 'notifications-outline'}
                size={20}
                color="#FFFFFF"
              />
              {unreadNotifs > 0 && (
                <View style={styles.cartHeaderBadge}>
                  <Text style={styles.cartHeaderBadgeText}>
                    {unreadNotifs > 99 ? '99+' : unreadNotifs}
                  </Text>
                </View>
              )}
            </Pressable>

            <Pressable
              style={styles.cartIconButton}
              onPress={() => router.push('/(tabs)/cart')}
              accessibilityRole="button"
              accessibilityLabel={`Giỏ hàng, ${cartCount} sản phẩm`}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="cart" size={22} color="#FFFFFF" />
              {cartCount > 0 && (
                <View style={styles.cartHeaderBadge}>
                  <Text style={styles.cartHeaderBadgeText}>
                    {cartCount > 99 ? '99+' : cartCount}
                  </Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {/* Search Input Pill with Yellow Search Button */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={17} color={colors.textMuted} style={styles.searchIcon} />
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => setSearch(text)}
            returnKeyType="search"
            placeholder="Tìm sản phẩm cận hạn, thương hiệu…"
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
          />
          {text ? (
            <Pressable
              onPress={() => {
                setText('');
                setSearch('');
              }}
              style={styles.clearBtn}
            >
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
          <Pressable style={styles.searchSubmit} onPress={() => setSearch(text)}>
            <Ionicons name="search" size={16} color="#1F2937" />
          </Pressable>
        </View>

        {/* Navigation Tab Bar matching web .nav-row / .main-nav (evenly distributed) */}
        <View style={styles.navRow}>
          {NAV_TABS.map((tab) => {
            const isSelected = activeNavTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => handleSelectNavTab(tab.id)}
                style={[styles.navTab, isSelected && styles.navTabSelected]}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.navTabText, isSelected && styles.navTabTextSelected]}
                >
                  {tab.label}
                </Text>
                {isSelected && <View style={styles.navTabIndicator} />}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Main Content Area */}
      {activeNavTab === 'stores' ? (
        <StoresView
          search={search}
          onVisitStore={(store) => {
            router.push({ pathname: '/store/[id]', params: { id: String(store.id) } });
          }}
        />
      ) : query.isLoading ? (
        <LoadingView message="Đang tải danh sách sản phẩm…" />
      ) : query.isError ? (
        <ErrorView error={query.error} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <View style={{ flex: 1 }}>
          {headerComponent}
          <EmptyView
            title="Chưa có sản phẩm phù hợp"
            text="Thử từ khóa hoặc bỏ bớt bộ lọc để tìm kiếm."
            action={
              <Pressable style={styles.resetBtnEmpty} onPress={resetFilters}>
                <Text style={styles.resetBtnEmptyText}>Xem tất cả sản phẩm</Text>
              </Pressable>
            }
          />
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={2}
          keyExtractor={(p) => String(p.id)}
          ListHeaderComponent={headerComponent}
          columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
          contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
          renderItem={({ item }) => <ProductCard product={item} />}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
          onEndReachedThreshold={0.4}
          refreshing={query.isRefetching && !query.isFetchingNextPage}
          onRefresh={() => void query.refetch()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topHeader: {
    backgroundColor: colors.primary,
    paddingTop: 10,
    paddingBottom: 0,
    paddingHorizontal: 16,
    gap: 10,
    shadowColor: colors.primaryDeep,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  navRow: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
    marginHorizontal: -16,
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  navTab: {
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 12,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTabSelected: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  navTabText: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: '#E6F6ED',
    textAlign: 'center',
  },
  navTabTextSelected: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  navTabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: '#FFD23F',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cartIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cartHeaderBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: colors.price,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  cartHeaderBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontFamily: fonts.bold,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: radius.pill,
  },
  locationText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#FFFFFF',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.pill,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    height: 38,
    padding: 0,
  },
  clearBtn: {
    padding: 6,
  },
  searchSubmit: {
    width: 36,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerContainer: {
    gap: 12,
    paddingTop: 12,
  },
  promoBanner: {
    marginHorizontal: 16,
    backgroundColor: colors.primaryDeep,
    borderRadius: radius.md,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 2,
  },
  promoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  promoBadgeText: {
    fontFamily: fonts.black,
    fontSize: 10,
    color: '#1F2937',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  promoTitle: {
    fontFamily: fonts.black,
    fontSize: 18,
    color: '#FFFFFF',
    lineHeight: 24,
  },
  promoHighlight: {
    color: colors.accent,
  },
  promoSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#D5EFE1',
    lineHeight: 16,
  },
  promoActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  promoCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  promoCtaText: {
    fontFamily: fonts.black,
    fontSize: 12,
    color: '#1F2937',
  },
  promoNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  promoNoteText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#D5EFE1',
  },
  serviceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  serviceItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  serviceDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.border,
    marginHorizontal: 10,
  },
  serviceTitle: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.text,
  },
  serviceDetail: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textMuted,
  },
  categorySection: {
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    borderRadius: radius.md,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primaryDark,
    textTransform: 'uppercase',
  },
  sectionSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  categoryScroll: {
    paddingHorizontal: 12,
    gap: 10,
  },
  categoryCard: {
    alignItems: 'center',
    gap: 5,
    width: 68,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  categoryCardSelected: {
    backgroundColor: colors.primarySoft,
  },
  categoryIconCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.text,
    textAlign: 'center',
  },
  categoryNameSelected: {
    fontFamily: fonts.bold,
    color: colors.primaryDark,
  },
  listingSection: {
    paddingHorizontal: 16,
    gap: 8,
  },
  listingHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listingHeading: {
    fontFamily: fonts.black,
    fontSize: 15,
    color: colors.primaryDark,
    textTransform: 'uppercase',
  },
  countBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  countText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.primaryDark,
  },
  sortBar: {
    gap: 8,
    paddingVertical: 4,
  },
  sortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sortPillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  sortPillTextActive: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.price,
    borderColor: colors.price,
  },
  filterPillText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  filterPillTextActive: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.dangerSoft,
  },
  resetBtnText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.danger,
  },
  resetBtnEmpty: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  resetBtnEmptyText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
});
