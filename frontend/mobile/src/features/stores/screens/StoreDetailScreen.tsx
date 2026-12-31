import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAssistantStore } from '@/features/assistant/store/assistantStore';
import { useSessionStore } from '@/core/auth/sessionStore';
import { useChat } from '@/features/chat/hooks/ChatProvider';
import { chatError } from '@/features/chat/chatClient';
import { ProductCard } from '@/features/products/components/ProductCard';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { EmptyView, ErrorView, LoadingView } from '@/shared/ui/StateViews';

import { useStoreDetail, useStoreProducts } from '../hooks/useStoreDetail';
import { useLocationStore } from '../store/locationStore';
import { distanceKm, distanceLabel, parseCoordinates } from '../utils/distance';

export function StoreDetailScreen({ storeId }: { storeId: number }) {
  const router = useRouter();
  const { client: chat } = useChat();
  const [openingChat, setOpeningChat] = useState(false);
  const storeQuery = useStoreDetail(storeId);
  const store = storeQuery.data;

  const [selectedCategory, setSelectedCategory] = useState<number | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [contactModalVisible, setContactModalVisible] = useState(false);

  const setContextStoreId = useAssistantStore((s) => s.setContextStoreId);
  useEffect(() => {
    setContextStoreId(storeId);
    return () => setContextStoreId(undefined);
  }, [storeId, setContextStoreId]);

  const origin = useLocationStore((s) => s.origin);

  const productsQuery = useStoreProducts(storeId, {
    search: activeSearch || undefined,
    categoryId: selectedCategory === 'all' ? undefined : selectedCategory,
  });

  const products = useMemo(
    () => productsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [productsQuery.data],
  );

  const totalProducts = productsQuery.data?.pages[0]?.total ?? store?.productCount ?? 0;

  // Calculate distance
  const distance = useMemo(() => {
    if (!store || !origin) return null;
    const storeCoords = parseCoordinates(store.latitude, store.longitude);
    return distanceKm(origin.coords, storeCoords);
  }, [store, origin]);

  const handleOpenMaps = () => {
    if (!store?.address) return;
    const query = encodeURIComponent(store.address);
    const url = `https://www.google.com/maps/search/?api=1&query=${query}`;
    void Linking.openURL(url);
  };

  const handleCallHotline = () => {
    if (store?.hotline) {
      void Linking.openURL(`tel:${store.hotline}`).catch(() => Alert.alert('Không thể gọi', 'Thiết bị chưa hỗ trợ gọi số điện thoại này.'));
    } else {
      Alert.alert('Chưa có số điện thoại', 'Cửa hàng chưa cập nhật hotline. Bạn có thể nhắn tin trực tiếp.');
    }
  };

  const handleOpenChat = async () => {
    const session = useSessionStore.getState().session;
    if (!session) { router.push('/login'); return; }
    if (session.role !== 'Buyer') { Alert.alert('Tin nhắn', 'Vui lòng dùng tài khoản người mua.'); return; }
    if (openingChat) return;
    setOpeningChat(true);
    try {
      const conversation = await chat.start(storeId);
      if (useSessionStore.getState().session?.accessToken !== session.accessToken) return;
      router.push({ pathname: '/chat/[id]', params: { id: conversation.maCuocTroChuyen } });
    } catch (error) { Alert.alert('Không mở được hội thoại', chatError(error)); }
    finally { setOpeningChat(false); }
  };

  if (storeQuery.isLoading) {
    return <LoadingView message="Đang tải thông tin cửa hàng…" />;
  }

  if (storeQuery.isError || !store) {
    return (
      <ErrorView
        error={storeQuery.error || new Error('Không tìm thấy cửa hàng')}
        onRetry={() => void storeQuery.refetch()}
      />
    );
  }

  const renderHeader = (
    <View style={styles.headerContainer}>
      {/* 1. Breadcrumbs */}
      <View style={styles.breadcrumbRow}>
        <Pressable onPress={() => router.push('/(tabs)')} hitSlop={6}>
          <Text style={styles.breadcrumbLink}>Trang chủ</Text>
        </Pressable>
        <Text style={styles.breadcrumbSep}>/</Text>
        <Pressable onPress={() => router.back()} hitSlop={6}>
          <Text style={styles.breadcrumbLink}>Cửa hàng</Text>
        </Pressable>
        <Text style={styles.breadcrumbSep}>/</Text>
        <Text style={styles.breadcrumbCurrent} numberOfLines={1}>
          {store.name}
        </Text>
      </View>

      {/* Store Lock Notice */}
      {store.isLocked && (
        <View style={styles.lockBanner}>
          <Ionicons name="alert-circle" size={18} color="#B45309" />
          <Text style={styles.lockBannerText}>
            Cửa hàng đang tạm khóa. Sản phẩm tạm thời không mở bán. Bạn vẫn có thể xem thông tin cửa hàng.
          </Text>
        </View>
      )}

      {/* 2. Hero Store Card (Matching Web Screenshot) */}
      <View style={styles.heroCard}>
        <View style={styles.heroMain}>
          <View style={styles.logoBox}>
            {store.image ? (
              <RemoteImage src={store.image} style={styles.logoImage} />
            ) : (
              <View style={styles.logoFallback}>
                <Ionicons name="storefront" size={32} color={colors.primary} />
              </View>
            )}
          </View>

          <View style={styles.heroDetails}>
            <Text style={styles.eyebrowTag}>GIAN HÀNG STILLGOOD</Text>
            <Text style={styles.storeName} numberOfLines={2}>
              {store.name}
            </Text>
            <View style={styles.addressLine}>
              <Ionicons name="location-outline" size={15} color={colors.primary} />
              <Text style={styles.addressText} numberOfLines={2}>
                {store.address}
              </Text>
            </View>
          </View>
        </View>

        {/* Action Buttons Row */}
        <View style={styles.actionRow}>
          <Pressable
            style={styles.actionBtn}
            onPress={handleOpenMaps}
            accessibilityRole="button"
          >
            <Ionicons name="navigate-outline" size={16} color="#1F2937" />
            <Text style={styles.actionBtnText}>Chỉ đường đến shop</Text>
          </Pressable>

          <Pressable
            style={styles.actionBtn}
            onPress={() => void handleOpenChat()}
            disabled={openingChat}
            accessibilityRole="button"
          >
            <Ionicons name="chatbubble-ellipses-outline" size={16} color="#1F2937" />
            <Text style={styles.actionBtnText}>{openingChat ? 'Đang mở…' : 'Nhắn tin'}</Text>
          </Pressable>
          <Pressable style={styles.actionBtn} onPress={() => setContactModalVisible(true)} accessibilityRole="button">
            <Ionicons name="call-outline" size={16} color="#1F2937" />
            <Text style={styles.actionBtnText}>Liên hệ</Text>
          </Pressable>
        </View>

        {/* 2 Metric / Stat Tiles */}
        <View style={styles.statsContainer}>
          {/* Tile 1: Products on sale */}
          <View style={styles.statTile}>
            <View style={styles.statIconBox}>
              <Ionicons name="cube-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.statTextBox}>
              <Text style={styles.statValue}>{store.productCount}</Text>
              <Text style={styles.statLabel}>Sản phẩm đang bán</Text>
            </View>
          </View>

          {/* Tile 2: Distance */}
          <View style={styles.statTile}>
            <View style={styles.statIconBox}>
              <Ionicons name="location-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.statTextBox}>
              <Text style={styles.statValue} numberOfLines={1}>
                {distance != null ? `Cách ${distanceLabel(distance)}` : 'Chưa xác định khoảng cách'}
              </Text>
              <Text style={styles.statLabel}>Khoảng cách đường thẳng</Text>
            </View>
          </View>
        </View>
      </View>

      {/* 3. Category Filter Pills */}
      <View style={styles.categoriesWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryPillsList}
        >
          {/* "Tất cả sản phẩm" pill */}
          <Pressable
            style={[
              styles.categoryPill,
              selectedCategory === 'all' && styles.categoryPillActive,
            ]}
            onPress={() => setSelectedCategory('all')}
          >
            <Text
              style={[
                styles.categoryPillText,
                selectedCategory === 'all' && styles.categoryPillTextActive,
              ]}
            >
              Tất cả sản phẩm
            </Text>
            <View
              style={[
                styles.categoryCountBadge,
                selectedCategory === 'all' && styles.categoryCountBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.categoryCountText,
                  selectedCategory === 'all' && styles.categoryCountTextActive,
                ]}
              >
                {store.productCount}
              </Text>
            </View>
          </Pressable>

          {/* Dynamic Categories */}
          {store.categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                style={[styles.categoryPill, isSelected && styles.categoryPillActive]}
                onPress={() => setSelectedCategory(cat.id)}
              >
                <Text
                  style={[
                    styles.categoryPillText,
                    isSelected && styles.categoryPillTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {cat.name}
                </Text>
                <View
                  style={[
                    styles.categoryCountBadge,
                    isSelected && styles.categoryCountBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryCountText,
                      isSelected && styles.categoryCountTextActive,
                    ]}
                  >
                    {cat.count}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* 4. In-shop Search Box */}
      <View style={styles.searchSection}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm sản phẩm trong shop này"
            placeholderTextColor={colors.textMuted}
            value={searchInput}
            onChangeText={setSearchInput}
            returnKeyType="search"
            onSubmitEditing={() => setActiveSearch(searchInput.trim())}
          />
          {searchInput ? (
            <Pressable
              onPress={() => {
                setSearchInput('');
                setActiveSearch('');
              }}
              hitSlop={6}
            >
              <Ionicons name="close-circle" size={17} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          style={styles.searchBtn}
          onPress={() => setActiveSearch(searchInput.trim())}
        >
          <Text style={styles.searchBtnText}>Tìm kiếm</Text>
        </Pressable>
      </View>

      {/* Result Meta Bar */}
      <View style={styles.resultMetaRow}>
        <Text style={styles.resultTitle}>
          {activeSearch ? `Kết quả cho "${activeSearch}"` : 'Sản phẩm của shop'}
        </Text>
        <Text style={styles.resultCount}>
          <Text style={styles.resultCountBold}>{totalProducts}</Text> sản phẩm
        </Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {productsQuery.isLoading ? (
        <View style={{ flex: 1 }}>
          {renderHeader}
          <LoadingView message="Đang tải sản phẩm của shop…" />
        </View>
      ) : productsQuery.isError ? (
        <View style={{ flex: 1 }}>
          {renderHeader}
          <ErrorView
            error={productsQuery.error}
            onRetry={() => void productsQuery.refetch()}
          />
        </View>
      ) : products.length === 0 ? (
        <FlatList
          data={[]}
          renderItem={() => null}
          ListHeaderComponent={
            <>
              {renderHeader}
              <EmptyView
                title={store.isLocked ? 'Cửa hàng đang tạm khóa' : 'Chưa có sản phẩm phù hợp'}
                text={
                  store.isLocked
                    ? 'Sản phẩm của cửa hàng tạm thời không bán.'
                    : 'Không tìm thấy sản phẩm trong danh mục này hoặc theo từ khóa tìm kiếm.'
                }
                iconName="cube-outline"
              />
            </>
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshing={productsQuery.isRefetching}
          onRefresh={() => void productsQuery.refetch()}
        />
      ) : (
        <FlatList
          data={products}
          numColumns={2}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={renderHeader}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => <ProductCard product={item} />}
          showsVerticalScrollIndicator={false}
          onEndReached={() => {
            if (productsQuery.hasNextPage && !productsQuery.isFetchingNextPage) {
              void productsQuery.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          refreshing={productsQuery.isRefetching && !productsQuery.isFetchingNextPage}
          onRefresh={() => {
            void storeQuery.refetch();
            void productsQuery.refetch();
          }}
          ListFooterComponent={
            productsQuery.isFetchingNextPage ? (
              <View style={styles.loadMoreFooter}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.loadMoreText}>Đang tải thêm sản phẩm…</Text>
              </View>
            ) : undefined
          }
        />
      )}

      {/* Modal: Liên hệ / Nhắn tin cửa hàng */}
      <Modal
        visible={contactModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setContactModalVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setContactModalVisible(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <Ionicons name="chatbubbles" size={22} color={colors.primary} />
                <Text style={styles.modalTitle}>Liên hệ gian hàng</Text>
              </View>
              <Pressable
                onPress={() => setContactModalVisible(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={styles.modalStoreName}>{store.name}</Text>
            <Text style={styles.modalStoreAddress}>{store.address}</Text>

            <View style={styles.contactDetailsBox}>
              <View style={styles.contactRow}>
                <Ionicons name="call-outline" size={16} color={colors.primary} />
                <Text style={styles.contactRowLabel}>Hotline shop:</Text>
                <Text style={styles.contactRowValue}>
                  {store.hotline || 'Chưa cập nhật'}
                </Text>
              </View>

              <View style={styles.contactRow}>
                <Ionicons name="time-outline" size={16} color={colors.primary} />
                <Text style={styles.contactRowLabel}>Giờ mở cửa:</Text>
                <Text style={styles.contactRowValue}>
                  {store.hours || '08:00 - 21:00 hàng ngày'}
                </Text>
              </View>

            </View>

            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, styles.modalBtnCall]}
                onPress={handleCallHotline}
              >
                <Ionicons name="call" size={16} color="#FFFFFF" />
                <Text style={styles.modalBtnCallText}>Gọi ngay</Text>
              </Pressable>

              <Pressable
                style={[styles.modalBtn, styles.modalBtnClose]}
                onPress={() => setContactModalVisible(false)}
              >
                <Text style={styles.modalBtnCloseText}>Đóng</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  listContent: {
    paddingBottom: 80,
  },
  columnWrapper: {
    gap: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  headerContainer: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },

  // 1. Breadcrumb
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 6,
  },
  breadcrumbLink: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primary,
  },
  breadcrumbSep: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  breadcrumbCurrent: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
    flexShrink: 1,
  },

  // Store Lock Banner
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 12,
    gap: 8,
  },
  lockBannerText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
  },

  // 2. Hero Store Card
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    marginBottom: 14,
  },
  heroMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 14,
  },
  logoBox: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  logoFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroDetails: {
    flex: 1,
    gap: 4,
  },
  eyebrowTag: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.primary,
    letterSpacing: 0.5,
  },
  storeName: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
    lineHeight: 24,
  },
  addressLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 2,
  },
  addressText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },

  // Action Buttons
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  actionBtn: {
    flex: 1,
    minWidth: 100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  actionBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#1F2937',
  },

  // Stats / Metric Tiles
  statsContainer: {
    gap: 8,
  },
  statTile: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    gap: 12,
  },
  statIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statTextBox: {
    flex: 1,
    gap: 2,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  statLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },

  // 3. Category Filter Pills
  categoriesWrapper: {
    marginBottom: 12,
  },
  categoryPillsList: {
    gap: 8,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 6,
  },
  categoryPillActive: {
    backgroundColor: '#E8F5E9',
    borderColor: colors.primary,
  },
  categoryPillText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#4B5563',
  },
  categoryPillTextActive: {
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  categoryCountBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
  },
  categoryCountBadgeActive: {
    backgroundColor: '#C8E6C9',
  },
  categoryCountText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.textMuted,
  },
  categoryCountTextActive: {
    color: colors.primary,
  },

  // 4. In-shop Search
  searchSection: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    padding: 0,
  },
  searchBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },

  // Result Meta
  resultMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
  },
  resultTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  resultCount: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  resultCountBold: {
    fontFamily: fonts.bold,
    color: colors.text,
  },

  // Load More Footer
  loadMoreFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  loadMoreText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },

  // Floating Action Button
  floatingAiBtn: {
    position: 'absolute',
    bottom: 24,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#087F45',
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
    zIndex: 99,
  },
  floatingAiText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  modalStoreName: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.primary,
    marginBottom: 4,
  },
  modalStoreAddress: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 16,
  },
  contactDetailsBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: radius.lg,
    padding: 14,
    gap: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  contactRowLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  contactRowValue: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.primary,
    textAlign: 'right',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnCall: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.primary,
  },
  modalBtnCallText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  modalBtnClose: {
    backgroundColor: '#F3F4F6',
  },
  modalBtnCloseText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
  },

  // AI Modal
  aiModalCard: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  aiModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderColor: '#F3F4F6',
  },
  aiModalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiModalTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.primary,
  },
  aiModalBody: {
    marginBottom: 14,
  },
  aiGreetingBox: {
    backgroundColor: '#E8F5E9',
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  aiGreetingTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primary,
    marginBottom: 6,
  },
  aiGreetingText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#2E7D32',
    lineHeight: 18,
  },
  aiSuggestionHeading: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
    marginBottom: 8,
  },
  aiSuggestionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F9FAFB',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    marginBottom: 8,
  },
  aiSuggestionText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#374151',
  },
  aiModalCloseBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiModalCloseText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
