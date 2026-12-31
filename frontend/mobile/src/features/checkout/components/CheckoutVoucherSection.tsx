import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { money } from '@/shared/utils/format';

import type { AvailableVoucher, VoucherPart } from '../types/checkout';

type Props = {
  platformVoucherCode: string;
  onChangePlatformVoucherCode: (code: string) => void;
  platformVoucherPart?: VoucherPart | null;
  shippingVoucherCode: string;
  onChangeShippingVoucherCode: (code: string) => void;
  shippingVoucherPart?: VoucherPart | null;
  availablePlatformVouchers: AvailableVoucher[];
  availableShippingVouchers: AvailableVoucher[];
};

export function CheckoutVoucherSection({
  platformVoucherCode,
  onChangePlatformVoucherCode,
  platformVoucherPart,
  shippingVoucherCode,
  onChangeShippingVoucherCode,
  shippingVoucherPart,
  availablePlatformVouchers,
  availableShippingVouchers,
}: Props) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Mã ưu đãi sàn StillGood</Text>

      {/* Platform Discount Voucher */}
      <View style={styles.block}>
        <Text style={styles.subLabel}>Mã giảm giá đơn hàng:</Text>
        <View style={styles.inputRow}>
          <TextInput
            placeholder="Nhập mã giảm giá sàn..."
            placeholderTextColor={colors.textMuted}
            value={platformVoucherCode}
            onChangeText={onChangePlatformVoucherCode}
            autoCapitalize="characters"
            style={styles.input}
          />
          {platformVoucherCode ? (
            <Pressable onPress={() => onChangePlatformVoucherCode('')} hitSlop={8}>
              <Text style={styles.clearText}>Xóa</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Chips */}
        {availablePlatformVouchers.length > 0 && (
          <View style={styles.chipsRow}>
            {availablePlatformVouchers.slice(0, 3).map((v) => (
              <Pressable
                key={v.ma}
                style={[styles.chip, platformVoucherCode === v.ma && styles.chipActive]}
                onPress={() => onChangePlatformVoucherCode(v.ma)}
              >
                <Text style={[styles.chipText, platformVoucherCode === v.ma && styles.chipTextActive]}>
                  {v.ma} (-{v.loaiGiam === 'PHAN_TRAM' ? `${v.giaTri}%` : money(v.giaTri)})
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {platformVoucherPart && (
          <View style={[styles.statusBox, platformVoucherPart.hopLe ? styles.sValid : styles.sInvalid]}>
            <Text style={styles.statusText}>
              {platformVoucherPart.hopLe
                ? `Đã áp dụng giảm: ${money(platformVoucherPart.soTienGiam)}`
                : `Không hợp lệ: ${platformVoucherPart.lyDo || 'Chưa đủ điều kiện'}`}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.divider} />

      {/* Free Shipping Voucher */}
      <View style={styles.block}>
        <Text style={styles.subLabel}>Mã miễn/giảm phí vận chuyển (Freeship):</Text>
        <View style={styles.inputRow}>
          <TextInput
            placeholder="Nhập mã Freeship sàn..."
            placeholderTextColor={colors.textMuted}
            value={shippingVoucherCode}
            onChangeText={onChangeShippingVoucherCode}
            autoCapitalize="characters"
            style={styles.input}
          />
          {shippingVoucherCode ? (
            <Pressable onPress={() => onChangeShippingVoucherCode('')} hitSlop={8}>
              <Text style={styles.clearText}>Xóa</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Chips */}
        {availableShippingVouchers.length > 0 && (
          <View style={styles.chipsRow}>
            {availableShippingVouchers.slice(0, 3).map((v) => (
              <Pressable
                key={v.ma}
                style={[styles.chip, shippingVoucherCode === v.ma && styles.chipActive]}
                onPress={() => onChangeShippingVoucherCode(v.ma)}
              >
                <Text style={[styles.chipText, shippingVoucherCode === v.ma && styles.chipTextActive]}>
                  {v.ma} (-{money(v.giaTri)})
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {shippingVoucherPart && (
          <View style={[styles.statusBox, shippingVoucherPart.hopLe ? styles.sValid : styles.sInvalid]}>
            <Text style={styles.statusText}>
              {shippingVoucherPart.hopLe
                ? `Đã áp dụng giảm phí ship: ${money(shippingVoucherPart.soTienGiam)}`
                : `Không hợp lệ: ${shippingVoucherPart.lyDo || 'Chưa đủ điều kiện'}`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  block: {
    gap: 8,
  },
  subLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    backgroundColor: colors.bg,
  },
  input: {
    flex: 1,
    height: 40,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  clearText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.danger,
    marginLeft: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textMuted,
  },
  chipTextActive: {
    color: colors.primary,
  },
  statusBox: {
    padding: 8,
    borderRadius: radius.sm,
  },
  sValid: {
    backgroundColor: '#DCFCE7',
  },
  sInvalid: {
    backgroundColor: '#FEE2E2',
  },
  statusText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
});
