import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { EmptyView, LoadingView } from '@/shared/ui/StateViews';
import { expiryTag } from '@/shared/utils/expiry';
import { money } from '@/shared/utils/format';

import { useCategories } from '../hooks/useCategories';
import { useSellerProducts } from '../hooks/useSellerProducts';

export function ProductsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');

  const { data, isLoading, isRefetching, refetch } = useSellerProducts();
  const { data: categories = [] } = useCategories();
  const products = data?.items ?? [];

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.maDanhMuc, c.tenDanhMuc])),
    [categories],
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return products;
    const q = search.toLowerCase();
    return products.filter((p) => p.tenSanPham.toLowerCase().includes(q));
  }, [products, search]);

  return (
    <View style={styles.screen}>
      {/* Top Header */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top + 8, 12) }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Quản lý Sản phẩm & Lô</Text>
          <Text style={styles.subTitle}>{products.length} mặt hàng đang quản lý</Text>
        </View>
        <Pressable
          style={styles.addBtn}
          onPress={() => router.push('/product/create')}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Text style={styles.addBtnText}>Thêm mới</Text>
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBarWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textLight} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm theo tên sản phẩm..."
            placeholderTextColor={colors.textLight}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={colors.textLight} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Products List */}
      {isLoading ? (
        <LoadingView message="Đang tải danh sách sản phẩm..." />
      ) : filtered.length === 0 ? (
        <EmptyView
          title="Không tìm thấy sản phẩm"
          text={search ? 'Không có sản phẩm nào khớp với từ khóa tìm kiếm.' : 'Cửa hàng chưa có sản phẩm nào.'}
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.maSanPham)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
          }
          renderItem={({ item }) => {
            const lots = item.lots ?? [];
            const activeLot = lots[0];
            const exp = activeLot?.hanSuDung ? expiryTag(activeLot.hanSuDung) : null;
            const imageSrc = item.hinhAnhChinh ?? item.hinhAnh ?? item.anhPhu?.[0];
            const categoryLabel =
              item.tenDanhMuc || categoryMap.get(item.maDanhMuc) || 'Chưa phân loại';

            return (
              <Pressable
                style={styles.productCard}
                onPress={() => router.push({ pathname: '/product/[id]', params: { id: String(item.maSanPham) } })}
              >
                <View style={styles.cardMain}>
                  {imageSrc ? (
                    <RemoteImage src={imageSrc} style={styles.thumb} />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Ionicons name="image-outline" size={24} color={colors.textLight} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.prodName} numberOfLines={2}>
                      {item.tenSanPham}
                    </Text>
                    <View style={styles.categoryRow}>
                      <Text style={styles.categoryText}>{categoryLabel}</Text>
                      {item.donViTinh && <Text style={styles.unitText}> · {item.donViTinh}</Text>}
                    </View>
                    <View style={styles.priceRow}>
                      <Text style={styles.currentPrice}>
                        {money(activeLot?.donGiaHienTai ?? item.giaGoc)}
                      </Text>
                      {activeLot && activeLot.donGiaGoc > activeLot.donGiaHienTai && (
                        <Text style={styles.originalPrice}>{money(activeLot.donGiaGoc)}</Text>
                      )}
                      {activeLot && activeLot.phanTramGiamGia > 0 && (
                        <View style={styles.discountPill}>
                          <Text style={styles.discountText}>-{Math.round(activeLot.phanTramGiamGia)}%</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </View>

                {/* Expiry Lots Summary */}
                <View style={styles.lotsBox}>
                  <View style={styles.lotsHeader}>
                    <Ionicons name="time" size={14} color="#D97706" />
                    <Text style={styles.lotsTitle}>
                      {lots.length > 0 ? `${lots.length} lô hàng đang có` : 'Chưa nhập lô hàng nào'}
                    </Text>
                    {activeLot && (
                      <Text style={styles.stockText}>
                        Tồn kho: <Text style={{ fontFamily: fonts.bold }}>{activeLot.soLuongHienTai}</Text>
                      </Text>
                    )}
                  </View>

                  {exp && (
                    <View style={styles.expInfo}>
                      <Text style={styles.expLabel}>Lô gần nhất:</Text>
                      <Text style={styles.expValue}>{exp.text}</Text>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  subTitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  addBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  searchBarWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.lg,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
    padding: 0,
  },
  listContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  productCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  cardMain: {
    flexDirection: 'row',
    gap: 12,
  },
  thumb: {
    width: 68,
    height: 68,
    borderRadius: radius.md,
  },
  thumbPlaceholder: {
    width: 68,
    height: 68,
    borderRadius: radius.md,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prodName: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
    lineHeight: 19,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textLight,
  },
  unitText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  currentPrice: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.primary,
  },
  originalPrice: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textLight,
    textDecorationLine: 'line-through',
  },
  discountPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  discountText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.danger,
  },
  lotsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radius.md,
    padding: 10,
    gap: 4,
  },
  lotsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lotsTitle: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.text,
  },
  stockText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  expInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  expValue: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#D97706',
  },
});
