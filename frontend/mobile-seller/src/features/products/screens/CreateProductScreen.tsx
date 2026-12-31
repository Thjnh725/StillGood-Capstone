import { parseLotInput } from '../lot-input';
import { LotDateFields } from '../components/LotDateFields';
import { ProductUnitPicker } from '../components/ProductUnitPicker';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSellerStore } from '@/core/store/sellerStore';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { TextField } from '@/shared/ui/TextField';

import { useCategories } from '../hooks/useCategories';
import { useCreateLot, useCreateProduct } from '../hooks/useSellerProducts';

export function CreateProductScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { activeStoreId } = useSellerStore();
  const categoriesQuery = useCategories();
  const categories = categoriesQuery.data ?? [];

  const createProductMutation = useCreateProduct();
  const createLotMutation = useCreateLot();

  const [tenSanPham, setTenSanPham] = useState('');
  const [giaGoc, setGiaGoc] = useState('');
  const [donViTinh, setDonViTinh] = useState('');
  const [maDanhMuc, setMaDanhMuc] = useState<number>(1);
  const [hinhAnh, setHinhAnh] = useState('');
  const [moTa, setMoTa] = useState('');

  // Initial lot
  const [soLuong, setSoLuong] = useState('10');
  const [giamGia, setGiamGia] = useState('30');
  const [manufacture, setManufacture] = useState('');
  const [expiry, setExpiry] = useState('');
  const [lotCode, setLotCode] = useState('');

  const handleSubmit = async () => {
    if (!tenSanPham.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên sản phẩm.');
      return;
    }
    const priceNum = Number(giaGoc);
    if (!priceNum || priceNum <= 0) {
      Alert.alert('Giá không hợp lệ', 'Vui lòng nhập giá gốc hợp lệ.');
      return;
    }

    try {
      if (!activeStoreId) throw new Error('Vui lòng chọn cửa hàng.');
      if (!donViTinh.trim()) throw new Error('Vui lòng chọn đơn vị tính.');
      const lotInput = parseLotInput({ manufacture, expiry, code: lotCode, quantity: soLuong, discount: giamGia }, new Date(), priceNum);
      const createdProd: any = await createProductMutation.mutateAsync({
        tenSanPham: tenSanPham.trim(),
        moTa: moTa.trim() || undefined,
        giaGoc: priceNum,
        donViTinh: donViTinh.trim() || 'gói',
        maDanhMuc,
        maCuaHang: activeStoreId,
        hinhAnh: hinhAnh.trim() || undefined,
      });

      const prodId = createdProd?.maSanPham;
      if (!prodId) throw new Error('Máy chủ chưa trả về mã sản phẩm; không thể tạo lô.');
      await createLotMutation.mutateAsync({ maSanPham: prodId,
        ...lotInput, donViTinh: donViTinh.trim() });

      Alert.alert('Thành công', 'Đã tạo sản phẩm và lô hàng cận hạn mới!', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert('Lỗi tạo sản phẩm', err?.message || 'Không thể tạo sản phẩm lúc này.');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingBottom: insets.bottom }]}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Thông tin cơ bản</Text>

          <TextField
            label="Tên sản phẩm *"
            placeholder="Ví dụ: Bánh mì Sandwich ngũ cốc"
            value={tenSanPham}
            onChangeText={setTenSanPham}
          />

          {/* Category Picker */}
          <View style={styles.fieldWrap}>
            <Text style={styles.fieldLabel}>Danh mục *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
              {categories.map((c) => (
                <Pressable
                  key={c.maDanhMuc}
                  style={[styles.catPill, maDanhMuc === c.maDanhMuc && styles.catPillActive]}
                  onPress={() => setMaDanhMuc(c.maDanhMuc)}
                >
                  <Text style={[styles.catText, maDanhMuc === c.maDanhMuc && styles.catTextActive]}>
                    {c.tenDanhMuc}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={styles.row}>
            <View style={{ flex: 2 }}>
              <TextField
                label="Giá gốc (VND) *"
                placeholder="Ví dụ: 50000"
                value={giaGoc}
                onChangeText={setGiaGoc}
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <ProductUnitPicker value={donViTinh} onChange={setDonViTinh} />
            </View>
          </View>

          <TextField
            label="Hình ảnh (URL)"
            placeholder="https://..."
            value={hinhAnh}
            onChangeText={setHinhAnh}
          />

          <TextField
            label="Mô tả sản phẩm"
            placeholder="Mô tả ngắn gọn về sản phẩm, thành phần, hương vị..."
            value={moTa}
            onChangeText={setMoTa}
            multiline
          />
        </View>

        {/* Initial Lot Card */}
        <View style={styles.card}>
          <View style={styles.lotHeader}>
            <Ionicons name="time" size={18} color="#D97706" />
            <Text style={styles.cardHeading}>Lô hàng cận hạn ban đầu</Text>
          </View>
          <Text style={styles.lotHint}>
            Khởi tạo ngay lô hàng với giá giải cứu hấp dẫn để thu hút khách hàng mua sớm.
          </Text>

          <LotDateFields manufacture={manufacture} onManufacture={setManufacture}
            expiry={expiry} onExpiry={setExpiry} code={lotCode} onCode={setLotCode} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Số lượng tồn"
                placeholder="10"
                value={soLuong}
                onChangeText={setSoLuong}
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="% Giảm giá"
                placeholder="30"
                value={giamGia}
                onChangeText={setGiamGia}
                keyboardType="numeric"
              />
            </View>
          </View>
        </View>

        <Button
          label={createProductMutation.isPending ? 'Đang tạo...' : 'Đăng bán sản phẩm ngay'}
          variant="primary"
          size="lg"
          onPress={handleSubmit}
          loading={createProductMutation.isPending}
          style={{ marginTop: 8 }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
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
    gap: 14,
  },
  cardHeading: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  fieldWrap: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
  },
  catRow: {
    gap: 8,
    paddingVertical: 2,
  },
  catPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: '#F1F5F9',
  },
  catPillActive: {
    backgroundColor: colors.primary,
  },
  catText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMuted,
  },
  catTextActive: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  lotHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lotHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
});
