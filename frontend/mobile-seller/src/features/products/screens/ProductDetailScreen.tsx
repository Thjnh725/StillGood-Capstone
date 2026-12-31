import { formatLotExpiry } from '@/shared/utils/lot-expiry-display';
import { parseLotInput } from '../lot-input';
import { LotDateFields } from '../components/LotDateFields';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { ErrorView, LoadingView } from '@/shared/ui/StateViews';
import { TextField } from '@/shared/ui/TextField';
import { formatApiDateTime } from '@/shared/utils/datetime';
import { expiryTag } from '@/shared/utils/expiry';
import { money } from '@/shared/utils/format';

import { useCategories } from '../hooks/useCategories';
import {
  useCreateLot,
  useProductLots,
  useSellerProducts,
  useUpdateLotPrice,
  type SellerProductLot,
} from '../hooks/useSellerProducts';

export function ProductDetailScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);

  const { data: prodData, isLoading: prodLoading } = useSellerProducts();
  const { data: categories = [] } = useCategories();
  const { data: lots = [], isLoading: lotsLoading, refetch: refetchLots } = useProductLots(productId);

  const product = prodData?.items.find((p) => p.maSanPham === productId);
  const categoryName =
    product?.tenDanhMuc ||
    categories.find((c) => c.maDanhMuc === product?.maDanhMuc)?.tenDanhMuc ||
    'Chưa phân loại';
  const coverImage = product?.hinhAnhChinh ?? product?.hinhAnh ?? product?.anhPhu?.[0];

  const createLotMutation = useCreateLot();
  const updatePriceMutation = useUpdateLotPrice();

  // Add Lot Modal State
  const [addLotVisible, setAddLotVisible] = useState(false);
  const [manufacture, setManufacture] = useState('');
  const [expiry, setExpiry] = useState('');
  const [lotCode, setLotCode] = useState('');
  const [newQty, setNewQty] = useState('10');
  const [newDiscount, setNewDiscount] = useState('40');

  // Reprice Modal State
  const [repriceModalVisible, setRepriceModalVisible] = useState(false);
  const [targetLot, setTargetLot] = useState<SellerProductLot | null>(null);
  const [repriceDiscount, setRepriceDiscount] = useState('50');

  const handleAddLot = async () => {
    if (!product) return;
    try {
      const lotInput = parseLotInput({ manufacture, expiry, code: lotCode,
        quantity: newQty, discount: newDiscount }, new Date(), product.giaGoc);
      await createLotMutation.mutateAsync({ maSanPham: productId, ...lotInput,
        donViTinh: product.donViTinh ?? undefined });
      setAddLotVisible(false);
      void refetchLots();
      Alert.alert('Thành công', 'Đã thêm lô hàng mới!');
    } catch (err: any) {
      Alert.alert('Lỗi', err?.message || 'Không thể tạo lô hàng lúc này.');
    }
  };

  const handleOpenReprice = (lot: SellerProductLot) => {
    setTargetLot(lot);
    setRepriceDiscount(String(Math.round(lot.phanTramGiamGia || 50)));
    setRepriceModalVisible(true);
  };

  const handleSaveReprice = async () => {
    if (!targetLot) return;
    const disc = Math.min(90, Math.max(0, Number(repriceDiscount) || 0));
    const newPrice = Math.round(targetLot.donGiaGoc * (1 - disc / 100));

    try {
      await updatePriceMutation.mutateAsync({
        lotId: targetLot.maLo,
        productId,
        price: newPrice,
        discountPercent: disc,
      });
      setRepriceModalVisible(false);
      void refetchLots();
      Alert.alert('Thành công', 'Đã cập nhật giá bán lô hàng!');
    } catch (err: any) {
      Alert.alert('Lỗi cập nhật giá', err?.message || 'Không thể đổi giá lúc này.');
    }
  };

  if (prodLoading || lotsLoading) return <LoadingView message="Đang tải dữ liệu sản phẩm..." />;
  if (!product) {
    return <ErrorView error={new Error('Không tìm thấy sản phẩm.')} />;
  }

  return (
    <View style={[styles.screen, { paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Product Overview Card */}
        <View style={styles.card}>
          <View style={styles.prodHeaderRow}>
            {coverImage ? (
              <RemoteImage src={coverImage} style={styles.prodImage} />
            ) : (
              <View style={styles.prodImagePlaceholder}>
                <Ionicons name="image-outline" size={32} color={colors.textLight} />
              </View>
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.prodTitle}>{product.tenSanPham}</Text>
              <Text style={styles.prodCategory}>{categoryName}</Text>
              <Text style={styles.prodBasePrice}>
                Giá niêm yết: <Text style={{ fontFamily: fonts.bold }}>{money(product.giaGoc)}</Text> / {product.donViTinh || 'đơn vị'}
              </Text>
            </View>
          </View>
          {product.moTa ? (
            <Text style={styles.prodDesc}>{product.moTa}</Text>
          ) : null}
        </View>

        {/* Lots Management Section */}
        <View style={styles.sectionHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Các lô hàng cận hạn ({lots.length})</Text>
            <Text style={styles.sectionSub}>Quản lý hạn sử dụng, số lượng tồn và giá giải cứu</Text>
          </View>
          <Pressable
            style={styles.addLotBtn}
            onPress={() => setAddLotVisible(true)}
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.addLotBtnText}>Thêm lô</Text>
          </Pressable>
        </View>

        {lots.length === 0 ? (
          <View style={styles.emptyLotsCard}>
            <Ionicons name="cube-outline" size={36} color={colors.textLight} />
            <Text style={styles.emptyLotsText}>Chưa có lô hàng nào được tạo.</Text>
            <Button
              label="Tạo lô hàng cận hạn đầu tiên"
              variant="primary"
              size="sm"
              onPress={() => setAddLotVisible(true)}
            />
          </View>
        ) : (
          lots.map((lot) => {
            const exp = expiryTag(lot.hanSuDung);
            const isNear = exp.tone === 'urgent' || exp.tone === 'expired';

            return (
              <View key={lot.maLo} style={[styles.lotCard, isNear && styles.lotCardUrgent]}>
                <View style={styles.lotTopRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.lotCode}>Lô: {lot.maLoCuaNguoiBan || `#${lot.maLo}`}</Text>
                    <View style={styles.expiryBadgeRow}>
                      <Ionicons
                        name="time-outline"
                        size={14}
                        color={isNear ? colors.danger : '#D97706'}
                      />
                      <Text style={[styles.expiryText, isNear && { color: colors.danger, fontFamily: fonts.bold }]}>
                        HSD: {formatLotExpiry(lot)} ({exp.text})
                      </Text>
                    </View>
                  </View>
                  <View style={styles.stockBadge}>
                    <Text style={styles.stockLabel}>Tồn kho</Text>
                    <Text style={styles.stockValue}>{lot.soLuongHienTai}</Text>
                  </View>
                </View>

                <View style={styles.lotDivider} />

                <View style={styles.lotBottomRow}>
                  <View>
                    <Text style={styles.priceLabel}>Giá giải cứu:</Text>
                    <View style={styles.priceDisplay}>
                      <Text style={styles.salePrice}>{money(lot.donGiaHienTai)}</Text>
                      {lot.phanTramGiamGia > 0 && (
                        <View style={styles.discountBadge}>
                          <Text style={styles.discountBadgeText}>-{Math.round(lot.phanTramGiamGia)}%</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <Pressable
                    style={styles.repriceBtn}
                    onPress={() => handleOpenReprice(lot)}
                  >
                    <Ionicons name="pricetag-outline" size={14} color="#087F45" />
                    <Text style={styles.repriceBtnText}>Đổi giá bán</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal: Add Lot */}
      <Modal
        visible={addLotVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddLotVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Thêm lô hàng cận hạn mới</Text>
              <Pressable
                onPress={() => setAddLotVisible(false)}
                hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
                accessibilityRole="button"
                accessibilityLabel="Đóng modal"
              >
                <Ionicons name="close" size={24} color={colors.textLight} />
              </Pressable>
            </View>

            <View style={{ gap: 14 }}>
              <LotDateFields manufacture={manufacture} onManufacture={setManufacture}
                expiry={expiry} onExpiry={setExpiry} code={lotCode} onCode={setLotCode} />
              <TextField
                label="Số lượng nhập kho"
                placeholder="10"
                value={newQty}
                onChangeText={setNewQty}
                keyboardType="numeric"
              />
              <TextField
                label="% Giảm giá giải cứu"
                placeholder="40"
                value={newDiscount}
                onChangeText={setNewDiscount}
                keyboardType="numeric"
              />

              <Button
                label={createLotMutation.isPending ? 'Đang tạo...' : 'Xác nhận thêm lô hàng'}
                variant="primary"
                size="lg"
                onPress={handleAddLot}
                loading={createLotMutation.isPending}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Reprice */}
      <Modal
        visible={repriceModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRepriceModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Điều chỉnh mức giảm giá</Text>
              <Pressable
                onPress={() => setRepriceModalVisible(false)}
                hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
                accessibilityRole="button"
                accessibilityLabel="Đóng modal"
              >
                <Ionicons name="close" size={24} color={colors.textLight} />
              </Pressable>
            </View>

            <View style={{ gap: 14 }}>
              <Text style={styles.modalSub}>
                Cập nhật chiết khấu cho lô {targetLot?.maLoCuaNguoiBan || `#${targetLot?.maLo}`}. Giá gốc: {money(targetLot?.donGiaGoc || 0)}.
              </Text>

              <TextField
                label="% Giảm giá mới (1 - 90%)"
                placeholder="50"
                value={repriceDiscount}
                onChangeText={setRepriceDiscount}
                keyboardType="numeric"
              />

              <Button
                label={updatePriceMutation.isPending ? 'Đang lưu...' : 'Áp dụng giá mới ngay'}
                variant="primary"
                size="lg"
                onPress={handleSaveReprice}
                loading={updatePriceMutation.isPending}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 10,
  },
  prodHeaderRow: {
    flexDirection: 'row',
    gap: 12,
  },
  prodImage: {
    width: 80,
    height: 80,
    borderRadius: radius.md,
  },
  prodImagePlaceholder: {
    width: 80,
    height: 80,
    borderRadius: radius.md,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prodTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  prodCategory: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textLight,
  },
  prodBasePrice: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  prodDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    lineHeight: 19,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  sectionSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  addLotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  addLotBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  emptyLotsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  emptyLotsText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  lotCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 10,
  },
  lotCardUrgent: {
    borderLeftWidth: 4,
    borderLeftColor: colors.danger,
  },
  lotTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lotCode: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  expiryBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expiryText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#D97706',
  },
  stockBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  stockLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textLight,
  },
  stockValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  lotDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  lotBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  priceLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textLight,
  },
  priceDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  salePrice: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.primary,
  },
  discountBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  discountBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.danger,
  },
  repriceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  repriceBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#087F45',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 20,
    gap: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  modalSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
});
